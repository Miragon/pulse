import type { EngineReply } from "./fake-c8-cluster.js"
import { businessIdOf, instanceRow, startOf } from "./medium-c8-rows.js"
import { type SearchBody, segmentPage } from "./medium-c8-search.js"
import {
  type ClusterInstance,
  type MediumCluster,
  showsIncident,
  tenantOf,
} from "./medium-c8-world.js"
import { type ClusterTake, type ClusterVersion, ELEMENT_AT } from "./medium-c8-processes.js"
import { type Segment, type SortKey, within } from "./medium-segments.js"
import { TIMES } from "./medium-world.js"

/**
 * The instance search of the medium Camunda 8 cluster (medium-c8-world.ts), `POST
 * /v2/process-instances/search` as medium-c8-routes.ts answers it, and what its other searches
 * share with it: an instance by its key, the versions a search names. A search names its instances
 * by version, process and tenant, by their keys, their caller's keys, their business id or their
 * `orderId` variable, by when they started and ended, whether they show an incident and the
 * element they wait at.
 */

const NEWEST_FIRST: readonly SortKey[] = [
  { key: "start", descending: true },
  { key: "id", descending: false },
]

/** The variables the world tells instances apart by: `orderId`, which holds the business id. */
const TOLD_APART = ["orderId"]

/** The instance a key names, none for another row's key or one the cluster never gave. */
export function instanceAt(cluster: MediumCluster, key: string): ClusterInstance[] {
  const row = cluster.rowAt(key)
  return row?.part === 0 ? [row.instance] : []
}

/** One instance as a segment, so a sort places it as any other. */
export const single = (
  cluster: MediumCluster,
  instance: ClusterInstance,
): Segment<ClusterInstance> => ({
  count: 1,
  row: () => instance,
  keys: {
    start: () => startOf(instance),
    ...(instance.ended ? { end: () => TIMES.ended(instance.version, instance.n) } : {}),
    incident: () => startOf(instance) + TIMES.incidentAfter,
    id: () => cluster.keyNumberOf(instance),
  },
})

/**
 * The versions a search names by key, by process and by tenant (#767 B7), each a cluster's
 * `tenantId` filter, `<default>` the default tenant's; every version without any of them.
 */
export function versionsNamed(
  cluster: MediumCluster,
  search: SearchBody,
): readonly ClusterVersion[] {
  const keys = search.values("processDefinitionKey")
  const processes = search.values("processDefinitionId")
  // Each tenant the cluster holds is a read of its own, which a counted call must ask by.
  const tenant = search.oneOf("tenantId", cluster.tenants())
  return cluster.versions.filter(
    (version) =>
      (keys === undefined || keys.includes(cluster.definitionKeyOf(version))) &&
      (processes === undefined || processes.includes(version.key)) &&
      (tenant === undefined || tenantOf(version) === tenant),
  )
}

/** The root a business id names and the instance it called, which carries its business id. */
function byBusinessId(cluster: MediumCluster, businessId: string): ClusterInstance[] {
  const roots = instanceAt(cluster, businessId.replace(/^bk-/, "")).filter(
    (instance) => businessIdOf(cluster, instance) === businessId,
  )
  return roots.flatMap((root) => [root, ...[cluster.calledBy(root) ?? []].flat()])
}

/** The instances whose `orderId` holds the value each condition names: its business id's. */
function byVariables(cluster: MediumCluster, search: SearchBody) {
  const conditions = search.variableValues(TOLD_APART)
  return conditions?.map(([, json]) => {
    const value: unknown = JSON.parse(json)
    return typeof value === "string" ? byBusinessId(cluster, value) : []
  })
}

/**
 * The instances a search names by their keys, by the keys of the instances that called them, by
 * their business id or by their variables, those all of them name; undefined where it names none.
 */
function namedInstances(cluster: MediumCluster, search: SearchBody) {
  const keys = search.values("processInstanceKey")
  const parents = search.values("parentProcessInstanceKey")
  const businessId = search.value("businessId")
  const lists = [
    keys?.flatMap((key) => instanceAt(cluster, key)),
    parents?.flatMap((key) =>
      instanceAt(cluster, key).flatMap((parent) => [cluster.calledBy(parent) ?? []].flat()),
    ),
    businessId === undefined ? undefined : byBusinessId(cluster, businessId),
    ...(byVariables(cluster, search) ?? []),
  ].filter((list) => list !== undefined)
  const same = (a: ClusterInstance) => (b: ClusterInstance) => cluster.keyOf(a) === cluster.keyOf(b)
  return lists.length === 0
    ? undefined
    : lists.reduce((kept, list) => kept.filter((instance) => list.some(same(instance))))
}

/** The element an instance is active at, where the search asks for one. */
function activeElement(search: SearchBody): string | undefined {
  return search.value("elementInstanceState") === "ACTIVE" ? search.value("elementId") : undefined
}

/**
 * The time windows of an instance search (#767 B3, B4): its start's range and its end's, which
 * holds ended instances alone; none of either takes every segment whole.
 */
function windowsOf(search: SearchBody) {
  const started = search.range("startDate", "start")
  const endedIn = search.range("endDate", "end")
  const bounds = [started, endedIn].filter((bound) => bound !== undefined)
  const cut = (segment: Segment<ClusterInstance>) =>
    bounds.length === 0 ? segment : within(segment, bounds)
  return { ended: endedIn === undefined ? search.exists("endDate") : true, cut }
}

export function instanceSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  search.sortedBy([
    ["startDate", "DESC"],
    ["processInstanceKey", "ASC"],
  ])
  const versions = versionsNamed(cluster, search)
  const { ended, cut } = windowsOf(search)
  const withIncident = search.flag("hasIncident")
  const element = activeElement(search)
  const take: ClusterTake = (fact) =>
    (withIncident === undefined || showsIncident(fact) === withIncident) &&
    (element === undefined || ELEMENT_AT[fact.state] === element)
  const takesEnded = ended !== false && withIncident !== true && element === undefined
  const takes = (instance: ClusterInstance) =>
    versions.includes(instance.version) &&
    (instance.ended ? takesEnded : ended !== true && take(cluster.factOf(instance)))
  const named = namedInstances(cluster, search)
  const segments =
    named === undefined
      ? versions.flatMap((version) => [
          ...(ended === true ? [] : cluster.running(version, take)),
          ...(takesEnded ? [cluster.endedOf(version)] : []),
        ])
      : named.filter(takes).map((instance) => single(cluster, instance))
  return segmentPage(search.cursor(), segments.map(cut), NEWEST_FIRST, (instance) =>
    instanceRow(cluster, instance),
  )
}
