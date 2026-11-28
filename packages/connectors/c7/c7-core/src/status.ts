/**
 * Aggregation of the status triage: definitions, incident groups, external task topics, jobs,
 * tasks and batches from the responses of round 1. Pure; `now` is injected (engine and client
 * clocks are assumed to agree, as for local containers).
 */

import {
  type DefinitionRow,
  type DefinitionStatisticsRow,
  statisticsByProcess,
} from "./definition-statistics.js"
import { isRetryable } from "./next.js"
import { compareText, compareTime, definitionKeyOf, field, num, type Rec, str } from "./records.js"
import { engineTime } from "./dates.js"
import { messageSignature } from "./message-signature.js"
import { isRootIncident } from "./root-incident.js"
import { compact, nonEmpty } from "./util.js"

/** A process's status: a key in one tenant, named only where it has one. */
export interface DefinitionStatus {
  readonly key: string
  /** The tenant its versions are deployed in; none for none. */
  readonly tenantId?: string
  readonly name?: string
  readonly latestVersion: number
  readonly versions: number
  readonly instances: number
  readonly failedJobs: number
  readonly incidents: number
}

/** Where a group's step looks: an activity of its process, a key in one tenant. */
interface ActivityScope {
  readonly processDefinitionKey: string
  /** The group's tenant; none for none. */
  readonly tenantId?: string
  readonly activityId: string
}

/**
 * What to look at for an incident group: the incidents of a type or the failed jobs of a job
 * definition (outside any process definition), a retry of an activity's failed jobs and external
 * tasks (to preview), or the incidents at an activity. A step at an activity names the group's
 * tenant where it has one, so the incidents list and the retry narrow to it; the retry of a group
 * without one whose key is deployed in a tenant too narrows to the versions without a tenant
 * (`withoutTenantId`), so it retries exactly the group's process.
 */
export type GroupStep =
  | { readonly action: "listIncidentsOfType"; readonly incidentType: string }
  | { readonly action: "listFailedJobs"; readonly jobDefinitionId?: string }
  | ({ readonly action: "retryActivity"; readonly withoutTenantId?: true } & ActivityScope)
  | ({ readonly action: "listIncidentsAtActivity" } & ActivityScope)

/**
 * `N`: the next step, structured (`GroupStep`) or the text a caller renders from it. A group lies in
 * one process, a key in one tenant (its versions'), which it names only where it has one.
 */
export interface IncidentGroup<N = GroupStep> {
  readonly processDefinitionKey: string
  /** The tenant of the version its incidents were raised on; none for none. */
  readonly tenantId?: string
  readonly activityId: string
  /** Only for incidents without a process definition (standalone jobs). */
  readonly jobDefinitionId?: string
  readonly type: string
  readonly message: string
  readonly count: number
  readonly firstAt: string
  readonly lastAt: string
  readonly rootCause?: string
  readonly processInstanceIds: readonly string[]
  readonly next: N
}

export interface TopicStatus {
  readonly topic: string
  readonly waiting: number
  readonly locked: number
  readonly lockExpired: number
  readonly failed: number
  readonly workers: readonly string[]
  readonly oldestWaitingSince?: string
  /** The earliest expired lock (LOCK_EXPIRED waits the stale threshold past it). */
  readonly oldestLockExpiredAt?: string
}

export interface JobStatus {
  readonly executable: number
  readonly overdue: number
  readonly oldestReadySince?: string
}

/** Incident groups list at most this many instance ids. */
const LISTED_INSTANCES = 3

/** Each deployed version of the statistics, by its id: its key and its tenant. */
function versionsById(statistics: readonly DefinitionStatisticsRow[]): Map<string, DefinitionRow> {
  return new Map(statistics.map((row) => [row.definition.id, row.definition]))
}

/** The keys of the statistics with a version deployed in a tenant. */
function keysInTenants(statistics: readonly DefinitionStatisticsRow[]): Set<string> {
  const inTenants = statistics.filter((row) => row.definition.tenantId !== null)
  return new Set(inTenants.map((row) => row.definition.key))
}

/** An incident's tenant: its version's (none for none), else the incident's own where unlisted. */
function tenantOf(version: DefinitionRow | undefined, incident: Rec): string | undefined {
  return version === undefined
    ? nonEmpty(str(incident, "tenantId"))
    : (version.tenantId ?? undefined)
}

/** Tenants in the order of their ids by code unit, none first. */
function compareTenants(left: string | undefined, right: string | undefined): number {
  if (left === right) return 0
  if (left === undefined) return -1
  if (right === undefined) return 1
  return left < right ? -1 : 1
}

/** Named keys without any deployed definition (a typo, or another engine). */
export function unknownKeys(
  statistics: readonly DefinitionStatisticsRow[],
  keys: readonly string[],
): string[] {
  const known = new Set(statistics.map((row) => row.definition.key))
  return keys.filter((key) => !known.has(key))
}

/**
 * The statistics per process, a key in one tenant, as the one fold gives them
 * (`statisticsByProcess`: the latest version by its version number in its tenant, the sums over its
 * versions there), so a key in two tenants is two rows, as on the overview's definitions table;
 * processes without instances, failed jobs and incidents only when their key is named. A named key
 * spans every tenant.
 */
export function definitionStatus(
  statistics: readonly DefinitionStatisticsRow[],
  keys: readonly string[],
): DefinitionStatus[] {
  return statisticsByProcess(statistics)
    .filter((process) => keys.length === 0 || keys.includes(process.key))
    .map((process) => ({
      key: process.key,
      ...compact({ tenantId: process.tenantId ?? undefined, name: process.latest.name }),
      latestVersion: process.latest.version,
      versions: process.versions.length,
      instances: process.instances,
      failedJobs: process.failedJobs,
      incidents: process.rootIncidents,
    }))
    .filter(
      (status) =>
        keys.includes(status.key) || status.instances + status.failedJobs + status.incidents > 0,
    )
    .toSorted(
      (left, right) =>
        right.incidents - left.incidents ||
        right.failedJobs - left.failedJobs ||
        right.instances - left.instances ||
        compareText(left.key, right.key) ||
        compareTenants(left.tenantId, right.tenantId),
    )
}

/**
 * The next step of a group: `keyInTenants` whether its key has a version in a tenant, so the retry
 * of a group without one names the versions without a tenant.
 */
function groupNext(
  scope: ActivityScope,
  incidentType: string,
  jobDefinitionId: string | undefined,
  keyInTenants: boolean,
): GroupStep {
  if (scope.processDefinitionKey === "") {
    // a job outside any process definition (a batch or a history cleanup job)
    return jobDefinitionId === undefined
      ? { action: "listIncidentsOfType", incidentType }
      : { action: "listFailedJobs", jobDefinitionId }
  }
  if (!isRetryable(incidentType)) return { action: "listIncidentsAtActivity", ...scope }
  const retry = { action: "retryActivity", ...scope } as const
  return keyInTenants && scope.tenantId === undefined ? { ...retry, withoutTenantId: true } : retry
}

/** The fields of a group step, in the order `defaultGroupOrder` compares them. */
function stepFields(step: GroupStep): string[] {
  const own = step as Partial<Record<string, string>>
  return [
    step.action,
    own.processDefinitionKey ?? "",
    own.activityId ?? "",
    own.incidentType ?? "",
    own.jobDefinitionId ?? "",
  ]
}

/** The tie-break of equal groups: action, then key, activity, incident type, job definition. */
export function defaultGroupOrder(left: GroupStep, right: GroupStep): number {
  const a = stepFields(left)
  const b = stepFields(right)
  return a.reduce((order, value, index) => order || compareText(value, b[index] ?? ""), 0)
}

/** Newest first, then by id. */
function newestFirst(left: Rec, right: Rec): number {
  return (
    compareTime(str(right, "incidentTimestamp"), str(left, "incidentTimestamp")) ||
    compareText(field(left, "id"), field(right, "id"))
  )
}

export interface GroupedIncidents {
  readonly groups: readonly (IncidentGroup & { readonly newest: Rec })[]
  readonly propagated: number
}

/**
 * The group of an incident: its process, key and tenant (else its job definition), activity, type,
 * message signature.
 */
function groupId(incident: Rec, key: string, tenantId: string | undefined): string {
  return [
    key === "" ? `job-definition:${field(incident, "jobDefinitionId")}` : key,
    tenantId ?? "",
    field(incident, "activityId"),
    field(incident, "incidentType"),
    messageSignature(field(incident, "incidentMessage")),
  ].join("\u0000")
}

function groupOf(
  members: readonly Rec[],
  inTenants: ReadonlySet<string>,
): IncidentGroup & { readonly newest: Rec } {
  const newest = members[0] ?? {}
  const key = field(newest, "processDefinitionKey")
  const activityId = field(newest, "activityId")
  const type = field(newest, "incidentType")
  const jobDefinitionId = key === "" ? str(newest, "jobDefinitionId") : undefined
  const scope = {
    processDefinitionKey: key,
    ...compact({ tenantId: str(newest, "processTenantId") }),
    activityId,
  }
  return {
    ...scope,
    ...compact({ jobDefinitionId }),
    type,
    message: field(newest, "incidentMessage"),
    count: members.length,
    firstAt: str(members.at(-1), "incidentTimestamp") ?? "",
    lastAt: field(newest, "incidentTimestamp"),
    processInstanceIds: [
      ...new Set(members.flatMap((member) => str(member, "processInstanceId") ?? [])),
    ].slice(0, LISTED_INSTANCES),
    next: groupNext(scope, type, jobDefinitionId, inTenants.has(key)),
    newest,
  }
}

/**
 * Root cause incidents grouped by process (a key in one tenant, its version's in the statistics,
 * else the incident's own), activity, type and message signature, so the same failure in a key's
 * two tenants is two groups; largest groups first, then the most recent, then `compareSteps` over
 * the next steps, then the tenant. Incidents of the failed jobs of a batch (`batchJobDefinitions`)
 * are left out: BATCH_FAILURES reports them.
 */
export function groupIncidents(
  incidents: readonly Rec[],
  statistics: readonly DefinitionStatisticsRow[],
  batchJobDefinitions: ReadonlySet<string> = new Set(),
  compareSteps: (left: GroupStep, right: GroupStep) => number = defaultGroupOrder,
): GroupedIncidents {
  const versionById = versionsById(statistics)
  const roots = incidents
    .filter(isRootIncident)
    .filter((incident) => !batchJobDefinitions.has(field(incident, "jobDefinitionId")))
  const groups = new Map<string, Rec[]>()
  for (const incident of roots.toSorted(newestFirst)) {
    const definitionId = str(incident, "processDefinitionId")
    const version = versionById.get(definitionId ?? "")
    const key = version?.key ?? definitionKeyOf(definitionId) ?? ""
    const tenantId = key === "" ? undefined : tenantOf(version, incident)
    const id = groupId(incident, key, tenantId)
    const member = { ...incident, processDefinitionKey: key, processTenantId: tenantId }
    groups.set(id, [...(groups.get(id) ?? []), member])
  }
  const inTenants = keysInTenants(statistics)
  return {
    groups: [...groups.values()]
      .map((members) => groupOf(members, inTenants))
      .toSorted(
        (left, right) =>
          right.count - left.count ||
          compareTime(right.lastAt, left.lastAt) ||
          compareSteps(left.next, right.next) ||
          compareTenants(left.tenantId, right.tenantId),
      ),
    propagated: incidents.filter((incident) => !isRootIncident(incident)).length,
  }
}

type TaskState = "failed" | "locked" | "lockExpired" | "waiting"

/**
 * Failed (no retries left), locked (lock in the future), waiting (never locked, or a reported
 * failure whose retry is due: the engine keeps the worker and sets the lock to the retry time),
 * else lock expired (a worker crashed or exceeded its lock).
 */
function taskState(task: Rec, now: number): TaskState {
  if (num(task, "retries") === 0) return "failed"
  const lock = engineTime(str(task, "lockExpirationTime"))
  if (lock === undefined) return "waiting"
  if (lock > now) return "locked"
  return str(task, "errorMessage") === undefined ? "lockExpired" : "waiting"
}

/** Since when a task waits: its retry time after a failure, else its create time. */
function waitingSince(task: Rec): string | undefined {
  return str(task, "errorMessage") === undefined
    ? str(task, "createTime")
    : (str(task, "lockExpirationTime") ?? str(task, "createTime"))
}

function earliest(times: readonly (string | undefined)[]): string | undefined {
  return times.filter((time) => time !== undefined).toSorted(compareTime)[0]
}

function topicOf(topic: string, members: readonly Rec[], now: number): TopicStatus {
  const of = (state: TaskState) => members.filter((task) => taskState(task, now) === state)
  const waiting = of("waiting")
  const expired = of("lockExpired")
  return {
    topic,
    waiting: waiting.length,
    locked: of("locked").length,
    lockExpired: expired.length,
    failed: of("failed").length,
    workers: [...new Set(of("locked").flatMap((task) => str(task, "workerId") ?? []))].sort(
      compareText,
    ),
    ...compact({
      oldestWaitingSince: earliest(waiting.map(waitingSince)),
      oldestLockExpiredAt: earliest(expired.map((task) => str(task, "lockExpirationTime"))),
    }),
  }
}

/** External tasks per topic, a partition: failed, locked, lock expired or waiting. */
export function topicStatus(tasks: readonly Rec[], now: number): TopicStatus[] {
  const topics = new Map<string, Rec[]>()
  for (const task of tasks) {
    const topic = field(task, "topicName")
    topics.set(topic, [...(topics.get(topic) ?? []), task])
  }
  return [...topics.entries()]
    .map(([topic, members]) => topicOf(topic, members, now))
    .toSorted((left, right) => compareText(left.topic, right.topic))
}

/** Executable jobs whose due date (or create time) is older than the threshold are overdue. */
export function jobStatus(
  executable: number,
  staleJobs: readonly Rec[],
  threshold: number,
): JobStatus {
  const ready = staleJobs
    .map((job) => str(job, "dueDate") ?? str(job, "createTime"))
    .filter((time) => (engineTime(time) ?? Number.POSITIVE_INFINITY) < threshold)
    .toSorted(compareTime)
  return { executable, overdue: ready.length, ...compact({ oldestReadySince: ready[0] }) }
}
