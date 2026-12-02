import { problemOf, topologyOf } from "./c8-cluster-world.js"
import type { EngineAnswer, EngineReply, SentRequest } from "./fake-c8-cluster.js"
import {
  businessIdOf,
  definitionRow,
  diagramOf,
  elementRows,
  elementStatistics,
  incidentRow,
  instanceRow,
  jobRows,
  processStatistics,
  startOf,
  taskRows,
  variableRows,
  versionStatistics,
} from "./medium-c8-rows.js"
import { listPage, SearchBody, segmentPage } from "./medium-c8-search.js"
import {
  type ClusterInstance,
  type MediumCluster,
  ownsIncident,
  showsIncident,
} from "./medium-c8-world.js"
import type { Take } from "./medium-query.js"
import { type Segment, type SortKey, within } from "./medium-segments.js"
import { ELEMENT_OF, TIMES, type Version } from "./medium-world.js"

/**
 * The REST answers of the medium Camunda 8 cluster (medium-c8-world.ts) under `/v2`, as a cluster
 * on 8.9 gives them: every search by the filter fields Pulse sends, in the order it asks for, paged
 * by cursor (the statistics by offset), each count to 10,000 and `hasMoreTotalItems` beyond; an
 * object by its key, the cluster's NOT_FOUND for a key it never gave; a version's element
 * statistics after the reads beside them (`AGGREGATION_MS`). Every request is recorded as
 * its operation, `METHOD <template>` with the path's keys as `{key}`, with the status of its answer
 * and what the route did not read of its body (medium-c8-search.ts); a request no route answers is
 * the cluster's 404 and recorded as `unanswered: METHOD <path>`.
 */

/** One request as the golden counts it. */
export interface ClusterOperation {
  readonly engine: string
  readonly operation: string
  readonly status: number
  readonly unread: readonly string[]
}

type Route = (search: SearchBody, key: string) => EngineReply

const TOPOLOGY = topologyOf("8.9.28")

/**
 * How long a version's element statistics take: a cluster aggregates them over its secondary
 * storage, so the reads beside them (a diagram, the called processes) end first in every run, and
 * a read that races them counts the same each time.
 */
const AGGREGATION_MS = 100

const NEWEST_FIRST: readonly SortKey[] = [
  { key: "start", descending: true },
  { key: "id", descending: false },
]
const NEWEST_INCIDENTS_FIRST: readonly SortKey[] = [
  { key: "incident", descending: true },
  { key: "id", descending: false },
]

const missing = (what: string, key: string) =>
  problemOf(404, "NOT_FOUND", `${what} with key '${key}' not found`, key)

/** A search the world refuses to guess at, which fails the golden: `why` it cannot answer. */
const refused = (path: string, why: string) => problemOf(400, "INVALID_ARGUMENT", why, path)

/** A search without the instance it reads within. */
const unscoped = (path: string) => refused(path, "The world answers this search per instance.")

/** The instance a key names, none for another row's key or one the cluster never gave. */
function instanceAt(cluster: MediumCluster, key: string): ClusterInstance[] {
  const row = cluster.rowAt(key)
  return row?.part === 0 ? [row.instance] : []
}

/** One instance as a segment, so a sort places it as any other. */
const single = (cluster: MediumCluster, instance: ClusterInstance): Segment<ClusterInstance> => ({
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
 * The versions a search names by key or by process, of the default tenant, the world's one; every
 * version without either.
 */
function versionsNamed(cluster: MediumCluster, search: SearchBody): readonly Version[] {
  const keys = search.values("processDefinitionKey")
  const processes = search.values("processDefinitionId")
  const tenant = search.value("tenantId")
  if (tenant !== undefined && tenant !== "<default>") return []
  return cluster.versions.filter(
    (version) =>
      (keys === undefined || keys.includes(cluster.definitionKeyOf(version))) &&
      (processes === undefined || processes.includes(version.key)),
  )
}

/** The root a business id names and the instance it called, which carries its business id. */
function byBusinessId(cluster: MediumCluster, businessId: string): ClusterInstance[] {
  const roots = instanceAt(cluster, businessId.replace(/^bk-/, "")).filter(
    (instance) => businessIdOf(cluster, instance) === businessId,
  )
  return roots.flatMap((root) => [root, ...[cluster.calledBy(root) ?? []].flat()])
}

/**
 * The instances a search names by their keys, by the keys of the instances that called them or by
 * their business id, those all of them name; undefined where it names none.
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

function instanceSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  search.sortedBy([
    ["startDate", "DESC"],
    ["processInstanceKey", "ASC"],
  ])
  const versions = versionsNamed(cluster, search)
  const { ended, cut } = windowsOf(search)
  const withIncident = search.flag("hasIncident")
  const element = activeElement(search)
  const take: Take = (fact) =>
    (withIncident === undefined || showsIncident(fact) === withIncident) &&
    (element === undefined || ELEMENT_OF[fact.state] === element)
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

/**
 * The incidents a search takes by their element and their type, a cause's (#767 C7): a failed
 * charge's type is `JOB_NO_RETRIES`, a refused mail's `UNHANDLED_ERROR_EVENT` (incidentRow).
 */
function incidentTake(search: SearchBody): Take {
  const element = search.value("elementId")
  const type = search.value("errorType")
  const typeOf = (state: string) =>
    state === "chargeFailed" ? "JOB_NO_RETRIES" : "UNHANDLED_ERROR_EVENT"
  return (fact) =>
    ownsIncident(fact) &&
    (element === undefined || ELEMENT_OF[fact.state] === element) &&
    (type === undefined || typeOf(fact.state) === type)
}

function incidentSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  search.sortedBy([
    ["creationTime", "DESC"],
    ["incidentKey", "ASC"],
  ])
  const state = search.value("state")
  if (state !== undefined && state !== "ACTIVE") {
    return refused("/v2/incidents/search", "The world holds open incidents alone.")
  }
  const versions = versionsNamed(cluster, search)
  const take = incidentTake(search)
  // A time window over when they were raised (#767 B3, C7's last hour).
  const raised = search.range("creationTime", "incident")
  const cut = (segment: Segment<ClusterInstance>) =>
    raised === undefined ? segment : within(segment, [raised])
  const keys = search.values("processInstanceKey")
  const segments =
    keys === undefined
      ? versions.flatMap((version) => cluster.running(version, take))
      : keys
          .flatMap((key) => instanceAt(cluster, key))
          .filter((instance) => !instance.ended && versions.includes(instance.version))
          .filter((instance) => take(cluster.factOf(instance)))
          .map((instance) => single(cluster, instance))
  return segmentPage(search.cursor(), segments.map(cut), NEWEST_INCIDENTS_FIRST, (instance) =>
    incidentRow(cluster, instance),
  )
}

function definitionSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const latest = search.flag("isLatestVersion")
  const processes = search.values("processDefinitionId")
  const tagged = search.value("versionTag") !== undefined
  const byVersion = search.sortedBy([["version", "DESC"]]) === 0
  const versions = cluster.versions.filter(
    (version) =>
      !tagged &&
      (latest === undefined || version.latest === latest) &&
      (processes === undefined || processes.includes(version.key)),
  )
  const ordered = byVersion ? [...versions].sort((a, b) => b.version - a.version) : versions
  return listPage(
    search.cursor(),
    ordered.map((version) => definitionRow(cluster, version)),
  )
}

/** The element instances of one instance: its path in start order, or the newest first. */
function elementSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const newestFirst =
    search.sortedBy(
      [
        ["startDate", "DESC"],
        ["elementInstanceKey", "DESC"],
      ],
      [
        ["startDate", "ASC"],
        ["elementInstanceKey", "ASC"],
      ],
    ) === 0
  const key = search.value("processInstanceKey")
  const state = search.value("state")
  if (key === undefined) return unscoped("/v2/element-instances/search")
  const rows = instanceAt(cluster, key)
    .flatMap((instance) => elementRows(cluster, instance))
    .filter((row) => state === undefined || row.state === state)
  return listPage(search.cursor(), newestFirst ? [...rows].reverse() : rows)
}

/** The jobs of one instance's elements, or the jobs their keys name. */
function jobSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const key = search.value("processInstanceKey")
  const elements = search.values("elementInstanceKey")
  const jobKeys = search.values("jobKey")
  const owners = jobKeys?.flatMap((jobKey) => [cluster.rowAt(jobKey)?.instance ?? []].flat())
  if (key === undefined && owners === undefined) return unscoped("/v2/jobs/search")
  const rows = [...(owners ?? instanceAt(cluster, key ?? ""))]
    .flatMap((instance) => jobRows(cluster, instance))
    .filter(
      (job) =>
        (key === undefined || job.processInstanceKey === key) &&
        (elements === undefined || elements.includes(job.elementInstanceKey)) &&
        (jobKeys === undefined || jobKeys.includes(job.jobKey)),
    )
  return listPage(search.cursor(), rows)
}

/** An instance's open user tasks, by the states asked for. */
function taskSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const key = search.value("processInstanceKey")
  const states = search.values("state")
  if (key === undefined) return unscoped("/v2/user-tasks/search")
  const rows = instanceAt(cluster, key)
    .flatMap((instance) => taskRows(cluster, instance))
    .filter((task) => states === undefined || states.includes(task.state))
  return listPage(search.cursor(), rows)
}

/** An instance's open message subscriptions: none waits on a message. */
function subscriptionSearch(search: SearchBody): EngineReply {
  search.sortedBy([["messageSubscriptionKey", "ASC"]])
  const key = search.value("processInstanceKey")
  search.values("messageSubscriptionState")
  return key === undefined
    ? unscoped("/v2/message-subscriptions/search")
    : listPage(search.cursor(), [])
}

/** The variables of the instances a search names, by their keys. */
function variableSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const keys = search.values("processInstanceKey")
  if (keys === undefined) return unscoped("/v2/variables/search")
  const rows = keys
    .flatMap((key) => instanceAt(cluster, key))
    .flatMap((instance) => variableRows(cluster, instance))
    .sort((a, b) => Number(a.variableKey) - Number(b.variableKey))
  return listPage(search.cursor(), rows)
}

/** An object by its key, else the cluster's NOT_FOUND. */
const found = (what: string, key: string, body: unknown): EngineReply =>
  body === undefined ? missing(what, key) : { body }

/** The routes of one cluster, by method and path template. */
function routesOf(cluster: MediumCluster): Readonly<Record<string, Route>> {
  const version = (key: string) => cluster.versionOf(key)
  const instance = (key: string) => instanceAt(cluster, key)[0]
  return {
    "GET /v2/topology": () => TOPOLOGY,
    "POST /v2/process-definitions/search": (search) => definitionSearch(cluster, search),
    "POST /v2/process-definitions/statistics/process-instances": (search) =>
      listPage(
        search.offset(),
        cluster
          .processes()
          .map((process) => processStatistics(cluster, process))
          .filter(
            (row) =>
              row.activeInstancesWithIncidentCount + row.activeInstancesWithoutIncidentCount > 0,
          ),
      ),
    "POST /v2/process-definitions/statistics/process-instances-by-version": (search) => {
      const process = search.value("processDefinitionId") ?? ""
      const versions = cluster.versionsOf(process).filter(({ running }) => running > 0)
      const rows = [...versions].reverse().map((each) => versionStatistics(cluster, each))
      return listPage(search.offset(), rows)
    },
    "GET /v2/process-definitions/{key}": (_, key) => {
      const held = version(key)
      return found("Process definition", key, held && definitionRow(cluster, held))
    },
    "GET /v2/process-definitions/{key}/xml": (_, key) => {
      const held = version(key)
      if (held === undefined) return missing("Process definition", key)
      return { raw: diagramOf(held), contentType: "text/xml;charset=UTF-8" }
    },
    "POST /v2/process-definitions/{key}/statistics/element-instances": (_, key) => {
      const held = version(key)
      if (held === undefined) return missing("Process definition", key)
      return { body: { items: elementStatistics(cluster, held) }, delayMs: AGGREGATION_MS }
    },
    "POST /v2/process-instances/search": (search) => instanceSearch(cluster, search),
    "GET /v2/process-instances/{key}": (_, key) => {
      const held = instance(key)
      return found("Process instance", key, held && instanceRow(cluster, held))
    },
    "POST /v2/element-instances/search": (search) => elementSearch(cluster, search),
    "GET /v2/element-instances/{key}": (_, key) => {
      const owner = cluster.rowAt(key)?.instance
      const rows = owner === undefined ? [] : elementRows(cluster, owner)
      return found(
        "Element instance",
        key,
        rows.find((row) => row.elementInstanceKey === key),
      )
    },
    "POST /v2/incidents/search": (search) => incidentSearch(cluster, search),
    "GET /v2/incidents/{key}": (_, key) => {
      const owner = cluster.rowAt(key)?.instance
      const row = owner === undefined ? undefined : incidentRow(cluster, owner)
      return found("Incident", key, row?.incidentKey === key ? row : undefined)
    },
    "POST /v2/jobs/search": (search) => jobSearch(cluster, search),
    "POST /v2/user-tasks/search": (search) => taskSearch(cluster, search),
    "POST /v2/message-subscriptions/search": (search) => subscriptionSearch(search),
    "POST /v2/variables/search": (search) => variableSearch(cluster, search),
  }
}

/** A request's operation: its method and its path with each key as `{key}`. */
function operationOf(method: string, path: string) {
  const key = path.split("/").find((segment) => /^\d+$/.test(segment)) ?? ""
  return { template: `${method} ${path.replace(/\/\d+(?=\/|$)/g, "/{key}")}`, key }
}

/** One cluster's answer to a request, its operation and what of its body it did not read. */
export function answerOf(
  cluster: MediumCluster,
  request: Pick<SentRequest, "method" | "target" | "body">,
  routes = routesOf(cluster),
) {
  const { template, key } = operationOf(request.method, request.target)
  const route = routes[template]
  if (route === undefined) {
    const reply = problemOf(404, "Not Found", `No endpoint ${template}.`, request.target)
    return { reply, operation: `unanswered: ${template}`, unread: [] }
  }
  const search = new SearchBody(JSON.parse(request.body ?? "{}") as Record<string, unknown>)
  const reply = route(search, key)
  return { reply, operation: template, unread: search.unread() }
}

/** The answer of the cluster `engine`, each request recorded in `sent`. */
export function clusterAnswer(
  cluster: MediumCluster,
  engine: string,
  sent: ClusterOperation[],
): EngineAnswer {
  const routes = routesOf(cluster)
  return (request) => {
    const { reply, operation, unread } = answerOf(cluster, request, routes)
    sent.push({ engine, operation, status: reply.status ?? 200, unread })
    return reply
  }
}
