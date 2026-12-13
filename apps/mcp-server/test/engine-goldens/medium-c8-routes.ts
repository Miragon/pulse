import { problemOf, topologyOf } from "./c8-cluster-world.js"
import type { EngineAnswer, EngineReply, SentRequest } from "./fake-c8-cluster.js"
import {
  definitionRow,
  diagramOf,
  elementRows,
  elementStatistics,
  incidentRow,
  instanceRow,
  jobRows,
  processStatistics,
  taskRows,
  variableRows,
  versionStatistics,
} from "./medium-c8-rows.js"
import { instanceAt, instanceSearch, single, versionsNamed } from "./medium-c8-instance-search.js"
import { listPage, SearchBody, segmentPage } from "./medium-c8-search.js"
import { shapeOf } from "./medium-c8-shapes.js"
import {
  type ClusterInstance,
  type MediumCluster,
  type OpenIncident,
  ownsIncident,
} from "./medium-c8-world.js"
import { type ClusterTake, ELEMENT_AT } from "./medium-c8-processes.js"
import { jobList } from "./medium-c8-jobs.js"
import { taskList } from "./medium-c8-tasks.js"
import { runElementPage, runJobs, runOwnVariables, runVariablePage } from "./medium-c8-run-reads.js"
import { lineOf } from "./medium-c8-settlement.js"
import { type Segment, type SortKey, within } from "./medium-segments.js"

/**
 * The REST answers of the medium Camunda 8 cluster (medium-c8-world.ts) under `/v2`, as a cluster
 * on 8.9 gives them: every search by the filter fields Pulse sends, in the order it asks for, paged
 * by cursor (the statistics by offset), each count to 10,000 and `hasMoreTotalItems` beyond; an
 * object by its key, the cluster's NOT_FOUND for a key it never gave; a version's element
 * statistics after the reads beside them (`AGGREGATION_MS`); the settlement run's lists page by
 * page (medium-c8-run-reads.ts). Every request is recorded as its operation, `METHOD <template>`
 * with the path's keys as `{key}`, with the status of its answer, what the route did not read of
 * its body, and the filter fields and orders the route answers and those the request asked by
 * (medium-c8-search.ts), for a search of a fixed shape its shapes (medium-c8-shapes.ts), a shape
 * it does not declare unread; a request no route answers is the cluster's 404 and recorded as
 * `unanswered: METHOD <path>`. The instance search is medium-c8-instance-search.ts'.
 */

/**
 * One request as the golden counts it: its operation and status, what of its body the route did
 * not read, and the filter fields and orders the route answers, those the request asked by.
 */
export interface ClusterOperation {
  readonly engine: string
  readonly operation: string
  readonly status: number
  readonly unread: readonly string[]
  readonly answerable: readonly string[]
  readonly asked: readonly string[]
  /** A write's body as it reached the cluster (medium-c8-writes.ts); a read records none. */
  readonly body?: Readonly<Record<string, unknown>>
  /** The key a write's path names, the object it went to; a read records none. */
  readonly key?: string
}

/** A route: its answer to a request's body, read as a search, and the key its path names. */
export type Route = (search: SearchBody, key: string) => EngineReply

const TOPOLOGY = topologyOf("8.9.28")

/**
 * How long a version's element statistics take: a cluster aggregates them over its secondary
 * storage, so the reads beside them (a diagram, the called processes) end first in every run, and
 * a read that races them counts the same each time.
 */
const AGGREGATION_MS = 100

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

/** The type of the incident an instance in a state holds (incidentRow, medium-c8-settlement.ts). */
const INCIDENT_TYPES: Readonly<Record<string, string>> = {
  chargeFailed: "JOB_NO_RETRIES",
  notifyFailed: "UNHANDLED_ERROR_EVENT",
  unbound: "CALLED_ELEMENT_ERROR",
  settling: "JOB_NO_RETRIES",
}

/**
 * The incidents a search takes by their element and their type, a cause's (#767 C7): a failed
 * charge's or a settlement line's type is `JOB_NO_RETRIES`, a refused mail's
 * `UNHANDLED_ERROR_EVENT`, a call that binds no process `CALLED_ELEMENT_ERROR`.
 */
function incidentTake(search: SearchBody): ClusterTake {
  const element = search.value("elementId")
  const type = search.value("errorType")
  return (fact) =>
    ownsIncident(fact) &&
    (element === undefined || ELEMENT_AT[fact.state] === element) &&
    (type === undefined || INCIDENT_TYPES[fact.state] === type)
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
  const cut = (segment: Segment<OpenIncident>) =>
    raised === undefined ? segment : within(segment, [raised])
  const keys = search.values("processInstanceKey")
  const segments =
    keys === undefined
      ? versions.flatMap((version) => cluster.incidents(version, take))
      : keys
          .flatMap((key) => instanceAt(cluster, key))
          .filter((instance) => !instance.ended && versions.includes(instance.version))
          .filter((instance) => take(cluster.factOf(instance)))
          .map((instance) => cluster.incidentsIn(single(cluster, instance)))
  return segmentPage(search.cursor(), segments.map(cut), NEWEST_INCIDENTS_FIRST, (incident) =>
    incidentRow(cluster, incident),
  )
}

/**
 * A definition search a cluster on 8.9 and 8.10 refuses before it reads, as a probe of
 * camunda/camunda 8.9.28 and 8.10.9 answered: its `processDefinitionKey` takes one key and no
 * operator (`$in`, `$eq`), and it takes no `$or`; none for one it parses.
 */
function unparsedDefinitionSearch(search: SearchBody): EngineReply | undefined {
  const operators = search.operators("processDefinitionKey") ?? []
  const field =
    operators.length > 0
      ? "processDefinitionKey"
      : search.operators("$or") === undefined
        ? undefined
        : "$or"
  if (field === undefined) return undefined
  return problemOf(
    400,
    "Bad Request",
    `Request property [filter.${field}] cannot be parsed`,
    "/v2/process-definitions/search",
  )
}

/**
 * The deployed versions a search names: the latest ones, a process's, by version newest first. A
 * search by a version tag (eu's call binds billing by one) finds none: no version carries a tag.
 * A search by a list of keys is refused as a cluster refuses it (`unparsedDefinitionSearch`).
 */
function definitionSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const unparsed = unparsedDefinitionSearch(search)
  if (unparsed !== undefined) return unparsed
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

const NEWEST_ELEMENTS_FIRST = [
  ["startDate", "DESC"],
  ["elementInstanceKey", "DESC"],
] as const
const IN_START_ORDER = [
  ["startDate", "ASC"],
  ["elementInstanceKey", "ASC"],
] as const
const IN_KEY_ORDER = [["elementInstanceKey", "ASC"]] as const

const byKey = (rows: ReturnType<typeof elementRows>) =>
  [...rows].sort((a, b) => Number(BigInt(a.elementInstanceKey) - BigInt(b.elementInstanceKey)))

/**
 * The element instances of one instance: its path in start order, the newest first, or in key
 * order, as a read of the scopes past its newest steps walks them (the run's start order is its
 * keys' order).
 */
function elementSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const order = search.sortedBy(NEWEST_ELEMENTS_FIRST, IN_START_ORDER, IN_KEY_ORDER)
  const key = search.value("processInstanceKey")
  const state = search.value("state")
  if (key === undefined) return unscoped("/v2/element-instances/search")
  const run = instanceAt(cluster, key).map((instance) => cluster.runOf(instance))[0]
  if (run !== undefined) {
    const page = runElementPage(search, run, state, order === 0)
    return page ?? refused("/v2/element-instances/search", "The run lists all or ACTIVE ones.")
  }
  const rows = instanceAt(cluster, key)
    .flatMap((instance) => elementRows(cluster, instance))
    .filter((row) => state === undefined || row.state === state)
  const ordered = order === 0 ? [...rows].reverse() : order === 2 ? byKey(rows) : rows
  return listPage(search.cursor(), ordered)
}

/** The jobs of an instance: the settlement run's those of the lines the keys name. */
function jobsOf(
  cluster: MediumCluster,
  instance: ClusterInstance,
  elements: readonly string[] | undefined,
  jobKeys: readonly string[] | undefined,
) {
  const run = cluster.runOf(instance)
  return run === undefined ? jobRows(cluster, instance) : runJobs(run, elements, jobKeys)
}

/**
 * The jobs of one instance's elements, or the jobs their keys name, each instance's once; beyond one
 * instance, the cluster's open jobs (medium-c8-jobs.ts), as the open job-worker user tasks of any
 * scope, an instance's too (none, #841 U6).
 */
function jobSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const key = search.value("processInstanceKey")
  const elements = search.values("elementInstanceKey")
  const jobKeys = search.values("jobKey")
  const owners = jobKeys?.flatMap((jobKey) => [cluster.rowAt(jobKey)?.instance ?? []].flat())
  const userTasks = search.value("type") !== undefined
  if (userTasks || (key === undefined && owners === undefined)) return jobList(cluster, search)
  const instances = owners ?? instanceAt(cluster, key ?? "")
  const once = new Map(instances.map((instance) => [cluster.keyOf(instance), instance]))
  const rows = [...once.values()]
    .flatMap((instance) => jobsOf(cluster, instance, elements, jobKeys))
    .filter(
      (job) =>
        (key === undefined || job.processInstanceKey === key) &&
        (elements === undefined || elements.includes(job.elementInstanceKey)) &&
        (jobKeys === undefined || jobKeys.includes(job.jobKey)),
    )
  return listPage(search.cursor(), rows)
}

/**
 * An instance's open user tasks, by the states asked for, its task list's the oldest first (#841
 * U6); beyond one instance, those of the cluster, of a process or of a version at an element
 * (medium-c8-tasks.ts, #841 U3).
 */
function taskSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const key = search.value("processInstanceKey")
  if (key === undefined) return taskList(cluster, search)
  search.sortedBy([["creationDate", "ASC"]])
  const states = search.values("state")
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

/** The variables of the instances a search names, by their keys; the settlement run's alone. */
function variableSearch(cluster: MediumCluster, search: SearchBody): EngineReply {
  const keys = search.values("processInstanceKey")
  if (keys === undefined) return unscoped("/v2/variables/search")
  const instances = keys.flatMap((key) => instanceAt(cluster, key))
  const runs = instances.map((instance) => cluster.runOf(instance))
  const [run] = runs
  if (instances.length === 1 && run !== undefined) return runVariablePage(search, run)
  if (runs.some((each) => each !== undefined)) {
    return refused("/v2/variables/search", "The world answers the run's variables alone.")
  }
  const rows = instances
    .flatMap((instance) => variableRows(cluster, instance))
    .sort((a, b) => Number(a.variableKey) - Number(b.variableKey))
  return listPage(search.cursor(), rows)
}

/** The search of an instance's own variables, and of one of them by its name, read whole. */
const SCOPE_SEARCH = "/v2/variables/search"
const NAMED_SEARCH = `${SCOPE_SEARCH}?truncateValues=false`

/**
 * The variables of one instance's own scope by its key (#841 M3), every instance's its order's, the
 * settlement run's its own two; `named`, the one a name names, whole, which the world holds of each
 * but the run's lines, a value it keeps as the cluster's preview alone.
 */
function scopeVariables(cluster: MediumCluster, search: SearchBody, named: boolean): EngineReply {
  const scope = search.value("scopeKey")
  const name = named ? search.value("name") : undefined
  const path = named ? NAMED_SEARCH : SCOPE_SEARCH
  if (scope === undefined || (named && name === undefined)) return unscoped(path)
  const rows = instanceAt(cluster, scope)
    .flatMap((instance) => {
      const run = cluster.runOf(instance)
      return run === undefined ? variableRows(cluster, instance) : runOwnVariables(run)
    })
    .filter((row) => name === undefined || row.name === name)
  if (named && rows.some(({ isTruncated }) => isTruncated)) {
    return refused(path, "The world keeps the run's lines as the cluster's preview alone.")
  }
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
    // A row per process and tenant that runs an instance.
    "POST /v2/process-definitions/statistics/process-instances": (search) =>
      listPage(
        search.offset(),
        cluster
          .processes()
          .flatMap((process) =>
            cluster.tenantsOf(process).map((tenant) => processStatistics(cluster, process, tenant)),
          )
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
    "POST /v2/incidents/search": (search) => incidentSearch(cluster, search),
    "GET /v2/incidents/{key}": (_, key) => {
      const at = cluster.rowAt(key)
      const run = at && cluster.runOf(at.instance)
      const line = run === undefined ? undefined : lineOf(run, key, "incident")
      const row =
        at === undefined ? undefined : incidentRow(cluster, { instance: at.instance, line })
      return found("Incident", key, row?.incidentKey === key ? row : undefined)
    },
    "POST /v2/jobs/search": (search) => jobSearch(cluster, search),
    "POST /v2/user-tasks/search": (search) => taskSearch(cluster, search),
    "POST /v2/message-subscriptions/search": (search) => subscriptionSearch(search),
    "POST /v2/variables/search": (search) =>
      search.value("scopeKey") === undefined
        ? variableSearch(cluster, search)
        : scopeVariables(cluster, search, false),
    [`POST ${NAMED_SEARCH}`]: (search) => scopeVariables(cluster, search, true),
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
    return { reply, operation: `unanswered: ${template}`, unread: [], answerable: [], asked: [] }
  }
  const search = new SearchBody(JSON.parse(request.body ?? "{}") as Record<string, unknown>)
  const reply = route(search, key)
  const shaped = shapeOf(template, search.shape())
  return {
    reply,
    operation: template,
    unread: [...search.unread(), ...shaped.unread],
    answerable: [...search.answerable(), ...shaped.answerable],
    asked: [...search.asked(), ...shaped.asked],
  }
}

/** The operations a cluster answers, by method and path template. */
export const clusterOperations = (cluster: MediumCluster) => Object.keys(routesOf(cluster))

/**
 * The answer of the cluster `engine`, each request recorded in `sent`; with `writes`, the routes of
 * the writes it takes too (medium-c8-writes.ts), each write recorded with its body and the key its
 * path names.
 */
export function clusterAnswer(
  cluster: MediumCluster,
  engine: string,
  sent: ClusterOperation[],
  writes: Readonly<Record<string, Route>> = {},
): EngineAnswer {
  const routes = { ...routesOf(cluster), ...writes }
  return (request) => {
    const { reply, ...answered } = answerOf(cluster, request, routes)
    const written = Object.hasOwn(writes, answered.operation)
    const write = written
      ? {
          body: JSON.parse(request.body ?? "{}") as Record<string, unknown>,
          key: operationOf(request.method, request.target).key,
        }
      : {}
    sent.push({ engine, status: reply.status ?? 200, ...answered, ...write })
    return reply
  }
}
