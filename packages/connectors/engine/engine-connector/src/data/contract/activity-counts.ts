/**
 * `engine_activity_counts` on an engine the server reads through the engine contract, a Camunda 8
 * cluster (#767, slice B2), in the form Camunda 7's answer takes (activity-counts-data.ts), read
 * through one runtime a call (`runtimeOf`, c8-core's `C8Runtime`), the caller's where it hands its
 * own (the cockpit's process, cluster-process.ts). What it counts, its versions
 * in each tenant or the one `tenantId` names, is `countedVersionsOf`'s. Per element the counts the
 * web app's process screen draws for one version, summed over the versions that run something
 * (`readVersionStatistics`, `summedPerElement`, D2), and the newest incident raised there among the
 * newest 200 of what is counted (`INCIDENT_SCAN_LIMIT`): the key's, or with `tenantId` or `version`
 * the newest 200 within each counted version that runs an incident, so a scan holds only what is
 * counted (Camunda 7 scans the key's newest 200, in the tenant, and keeps the counted versions'
 * rows). Per element too its jobs without retries, counted in the key's process of each tenant (or
 * in the version asked) where a version's statistics show an incident raised there, else 0 without
 * a read, a lower bound where the cluster stopped counting or the process holds such jobs that name
 * no element (element-failed-jobs.ts, #841 J6); in the same scopes its open user tasks and the
 * oldest's creation where it may hold a task and holds a token, else 0 without a read, null where a
 * Camunda user task runs a token while the cluster lists no task there (decision 13), a lower
 * bound where it stopped counting (element-open-tasks.ts, #841 U3). What the contract does not hold
 * is null, never 0: the latest incident of a called instance (a cluster's search by process holds
 * none of a called instance's). A container the cluster left undivided follows engine-core's rule
 * for such a row: its incidents together, their split null, its running a lower bound, all marked
 * `undivided`; summed with a version that split it, that version adds its own and called
 * incidents, and its instances waiting on an incident inside count as running. The versions and
 * the element statistics are primary, and the jobs without retries and the open user tasks are the
 * tool's primary too, as Camunda 7 counts them; the cockpit's process takes them as an enrichment
 * of its counts per element (`CountsRead.counts`), each row's null where its count failed, so a
 * failed count costs it no badge. The diagram and the newest incidents are enrichments, null where
 * their read failed, the caller's cancellation failing the call, and an answer that misses one of
 * them, its jobs without retries or its open user tasks is kept for no one. The answer stands on a
 * floor of 30 s per configured engine and arguments that every caller shares (owner decision Q9 of
 * #767: everyone reads a cluster through the server's one client), its versions' statistics, jobs
 * without retries and open user tasks read with it alone, so the tool and the cockpit's process
 * share one read of them.
 */

import type { DiagramBadge } from "@miragon/pulse-board/builder"
import {
  BpmnProcessId,
  DefinitionId,
  type Incident,
  type IncidentFilter,
  type JobCount,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { bpmnProcessNameOf, readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import { partOf, sharedSince } from "../../lib/engine/runtime-parts.js"
import { createOwnerCache } from "../../lib/engine/per-engine.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { cancellationOf } from "../../lib/engine/runtime-errors.js"
import { boundFailureText } from "../../lib/mcp/failure-text.js"
import { placeOnDiagram } from "../activity-diagram.js"
import {
  type ActivityCountsArgs,
  type ActivityCountsData,
  type ActivityCountsRow,
  byLoad,
  decorationsOf,
  type IncidentNote,
} from "../activity-counts-data.js"
import { INCIDENT_SCAN_LIMIT } from "../engine-reads.js"
import { SCREEN_FLOOR_MS } from "../screens/screen-floor.js"
import { type CountedVersions, countedVersionsOf } from "./counted-versions.js"
import { readVersionStatistics, summedPerElement } from "./element-counts.js"
import { readElementFailedJobs } from "./element-failed-jobs.js"
import { type ElementTasks, readElementOpenTasks } from "./element-open-tasks.js"
import { elementScopesOf } from "./element-scopes.js"
import { enrichment, type Missed } from "./enrichment.js"

/** Answers an engine keeps; past it the least recently used one goes. */
const COUNTS_PER_ENGINE = 32

/** Why the jobs without retries or the open user tasks of an answer were not counted. */
interface CountsFailure {
  readonly error: unknown
}

/**
 * An answer, whether every enrichment of it was read (only such an answer stays), when the oldest
 * count it took from another part of its call was sent (`sharedSince`), which it names and its
 * floor ages from where that is older than its own start, and where its rows' jobs without
 * retries or open user tasks are null, why (`countsFailure`, the first of them), which its caller
 * judges (`CountsRead.counts`).
 */
interface Answer {
  readonly data: ActivityCountsData
  readonly whole: boolean
  readonly readAt: number
  readonly countsFailure?: CountsFailure
}

/**
 * The floor under the answers: per configured engine and arguments, every caller's, gone after a
 * write tool answered on the engine (`dropOnWrite`).
 */
const countsFloor = createOwnerCache<Answer>({
  maxEntries: COUNTS_PER_ENGINE,
  maxCallers: 1,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  keep: ({ whole }) => whole,
  readAt: ({ readAt }) => readAt,
  shared: true,
  dropOnWrite: true,
})

/**
 * The newest open incidents of what is counted, newest first: the key's, or, where `tenantId` or
 * `version` narrows it, each counted version's that runs an incident (a search by process spans
 * every tenant and version), of the versions counted alone.
 */
async function newestIncidents(
  runtime: ProcessRuntime,
  args: ActivityCountsArgs,
  counted: CountedVersions,
): Promise<Incident[]> {
  const filters: IncidentFilter[] =
    args.version === undefined && args.tenantId === undefined
      ? [{ bpmnProcessId: BpmnProcessId(args.processDefinitionKey) }]
      : counted.troubled.map((id) => ({ definitionId: DefinitionId(id) }))
  const pages = await Promise.all(
    filters.map((filter) => runtime.searchIncidents(filter, { limit: INCIDENT_SCAN_LIMIT })),
  )
  const ids = new Set(counted.versions.map(({ id }) => id))
  return pages
    .flatMap(({ items }) => items)
    .filter((incident) => ids.has(incident.definition.id))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

/** The newest incident raised at each element, of the incidents newest first. */
function latestByElement(incidents: readonly Incident[]): Map<string, Incident> {
  const latest = new Map<string, Incident>()
  for (const incident of incidents) {
    if (!latest.has(incident.elementId)) latest.set(incident.elementId, incident)
  }
  return latest
}

const noteOf = (incident: Incident | undefined): IncidentNote | null =>
  incident === undefined
    ? null
    : {
        message: incident.message === "" ? null : boundFailureText(incident.message),
        at: incident.createdAt,
      }

/** An undivided container's marks: its split unknown, the root incidents known to be its own. */
function undividedOf({ undivided, ownIncidentsAtLeast }: DiagramBadge) {
  if (undivided === undefined) return {}
  return { undivided, ...(ownIncidentsAtLeast === undefined ? {} : { ownIncidentsAtLeast }) }
}

/**
 * An element's jobs without retries, of the counts `failed` holds per element: null where they were
 * not counted (`failed` null), none where the element was not read, a lower bound flagged.
 */
function failedJobsOf(failed: ReadonlyMap<string, JobCount> | null, elementId: string) {
  if (failed === null) return { failedJobs: null }
  const counted = failed.get(elementId)
  if (counted === undefined) return { failedJobs: 0 }
  return counted.atLeast === true
    ? { failedJobs: counted.count, failedJobsAtLeast: true as const }
    : { failedJobs: counted.count }
}

/**
 * An element's open user tasks and the oldest's creation, of those `tasks` holds per element: null
 * where they were not counted (`tasks` null) or could not be (decision 13), none where the element
 * was not read, a lower bound flagged, the oldest null where unknown.
 */
function openTasksOf(tasks: ReadonlyMap<string, ElementTasks> | null, elementId: string) {
  const open = tasks === null ? null : tasks.get(elementId)
  if (open === undefined) return { openTasks: 0, oldestOpenTask: null }
  if (open === null) return { openTasks: null, oldestOpenTask: null }
  return {
    openTasks: open.count,
    ...(open.atLeast === true ? { openTasksAtLeast: true as const } : {}),
    oldestOpenTask: open.oldestUnknown === true ? null : open.oldest,
  }
}

/** What a row counts besides its statistics: its jobs without retries and its open user tasks. */
interface Counted {
  readonly failed: ReadonlyMap<string, JobCount> | null
  readonly tasks: ReadonlyMap<string, ElementTasks> | null
}

/**
 * An element's row: its counts as the engine gives them, what the contract does not hold null; an
 * undivided container's incidents together, their split null and its running a lower bound, marked.
 */
function rowOf(
  statistic: DiagramBadge,
  place: ReturnType<typeof placeOnDiagram>,
  latest: Incident | undefined,
  { failed, tasks }: Counted,
): ActivityCountsRow {
  const { activityName, inDiagram } = place(statistic.elementId)
  return {
    activityId: statistic.elementId,
    name: activityName,
    inDiagram,
    running: statistic.active,
    ...openTasksOf(tasks, statistic.elementId),
    incidents: statistic.incidents,
    incidentsInCalledInstances:
      statistic.undivided === undefined ? statistic.incidentsInCalledInstances : null,
    ...failedJobsOf(failed, statistic.elementId),
    latestIncident: statistic.incidents > 0 ? noteOf(latest) : null,
    latestIncidentInCalledInstances: null,
    ...undividedOf(statistic),
  }
}

/** One read of the counts: the engine, the call's runtime, the arguments, what it missed. */
interface Reading {
  readonly engine: ResolvedContractEngine
  readonly runtime: ProcessRuntime
  readonly args: ActivityCountsArgs
  readonly missed: Missed
}

/**
 * The counts per element `read` reads, or why it did not: the caller's cancellation fails the
 * call, any other failure is the caller's to judge (`CountsRead.counts`).
 */
async function settled<Counts>(read: Promise<Counts>): Promise<Counts | CountsFailure> {
  try {
    return await read
  } catch (error: unknown) {
    if (cancellationOf(error) !== undefined) throw error
    return { error }
  }
}

/** A read's counts per element, or null where it failed. */
const readOrNull = <Counts>(
  read: Map<string, Counts> | CountsFailure,
): Map<string, Counts> | null => (read instanceof Map ? read : null)

/**
 * The diagram, then the counts of the versions held, through the call's runtime: a version's
 * statistics that read the diagram for its containers then find it read; then, in the key's
 * process of each tenant where every version is counted, else in each version, the jobs without
 * retries at the elements those statistics show an incident at and the open user tasks at those
 * that may hold one and hold a token.
 */
async function diagramAndCounts(
  { engine, runtime, args, missed }: Reading,
  counted: CountedVersions,
) {
  const xml = await enrichment(diagramXmlOf(engine, counted.diagram.id, runtime), missed)
  const versions = await readVersionStatistics(runtime, counted.held)
  const scopes = elementScopesOf(args, counted.summaries, versions)
  const [failed, tasks] = await Promise.all([
    settled(readElementFailedJobs(runtime, scopes)),
    settled(readElementOpenTasks(runtime, scopes, { id: counted.diagram.id, xml })),
  ])
  const failure = [failed, tasks].find((read): read is CountsFailure => !(read instanceof Map))
  const counts: Counted = { failed: readOrNull(failed), tasks: readOrNull(tasks) }
  return { xml, elements: summedPerElement(versions), counts, failure }
}

async function readActivityCounts(
  engine: ResolvedContractEngine,
  args: ActivityCountsArgs,
  nowMs: number,
  runtime: ProcessRuntime,
): Promise<Answer> {
  const missed: Missed = { part: false }
  const counted = await countedVersionsOf(engine, runtime, args)
  const { diagram } = counted
  const [{ xml, elements, counts, failure }, incidents] = await Promise.all([
    diagramAndCounts({ engine, runtime, args, missed }, counted),
    counted.troubled.length > 0
      ? enrichment(newestIncidents(runtime, args, counted), missed)
      : null,
  ])
  const place = placeOnDiagram(xml)
  const latest = latestByElement(incidents ?? [])
  const rows = [...elements.values()]
    .map((statistic) => ({
      statistic,
      row: rowOf(statistic, place, latest.get(statistic.elementId), counts),
    }))
    .sort((left, right) => byLoad(left.row, right.row))
  const key = args.processDefinitionKey
  const readAt = sharedSince(runtime)
  const data: ActivityCountsData = {
    engine: engine.engineId,
    processDefinitionKey: key,
    ...counted.tenants,
    processDefinitionName: diagram.name ?? bpmnProcessNameOf(readBpmnNames(xml ?? ""), key),
    asOf: new Date(Math.min(nowMs, readAt)).toISOString(),
    definitionId: diagram.id,
    version: diagram.version,
    versionsCounted: counted.versions.length,
    decorations: decorationsOf(
      xml,
      rows.map(({ statistic }) => statistic),
    ),
    activities: rows.map(({ row }) => row),
  }
  if (failure === undefined) return { data, whole: !missed.part, readAt }
  return { data, whole: false, readAt, countsFailure: failure }
}

/** How the counts are read: when, the runtime of the call, and how a count's failure tells. */
interface CountsRead {
  readonly nowMs?: number
  /** The call's runtime, which its other reads share; on a miss a runtime of its own. */
  readonly runtime?: ProcessRuntime
  /**
   * How a failed count of the jobs without retries or of the open user tasks tells: `primary`
   * (the default, the tool's, as Camunda 7 counts them) fails the call by its failure;
   * `enrichment` (the cockpit's process, whose counts per element are one) leaves each row's null
   * for what failed and keeps the rest. Either way the answer stays for no one, and the calls that
   * share its read judge it each by their own.
   */
  readonly counts?: "primary" | "enrichment"
}

/**
 * The counts of `args` on `engine`, kept for 30 s per configured engine and arguments, the tenant
 * among them, for every caller, read through the call's `runtime` where it names one.
 */
export async function buildContractActivityCounts(
  engine: ResolvedContractEngine,
  args: ActivityCountsArgs,
  { nowMs, runtime, counts = "primary" }: CountsRead = {},
): Promise<ActivityCountsData> {
  const id = JSON.stringify([
    args.processDefinitionKey,
    args.tenantId ?? null,
    args.version ?? null,
  ])
  const answer = await countsFloor(engine.backend, id, () =>
    readActivityCounts(engine, args, nowMs ?? Date.now(), partOf(engine, runtime)),
  )
  if (answer.countsFailure !== undefined && counts === "primary") throw answer.countsFailure.error
  return answer.data
}
