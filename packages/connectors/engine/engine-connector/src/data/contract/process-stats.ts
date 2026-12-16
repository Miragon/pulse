/**
 * `engine_process_stats` on an engine the server reads through the engine contract, a Camunda 8
 * cluster (#767, slice B4), in the form Camunda 7's answer takes (process-stats-data.ts), read
 * through one runtime a call (`runtimeOf`, c8-core's `C8Runtime`). What it counts follows the
 * counted versions' rules (`countedVersionsOf`, as `engine_activity_counts` on a cluster): with
 * `tenantId` the key's process in that tenant, else the key in each tenant the engine's processes
 * name it in, folded and listed in `tenants`.
 *
 * - Now: running and instances with an incident, each version's as the cluster's statistics give
 *   them (what the process screen shows, read without the versions' open incidents,
 *   `listVersionRuns`), summed; the open root incidents as the engine screen's list of processes
 *   counts them (`readEngineProcesses`, what `engine_status` and `engine_get_screen` show, D2),
 *   `incidentsAtLeast` where its search stopped counting, the counted versions' own
 *   (`listVersions`) only where the list has no row of the key yet; the last 24 hours' starts and
 *   ends as below.
 * - Over the range: per bucket the instances that started in it and those that ended in it, the
 *   contract's counts in a time window (`countInstances` with `startedAfter`/`startedBefore`,
 *   `endedAfter`/`endedBefore`, from the bucket's start inclusive to its end exclusive), passed
 *   straight through: exact, `{ atLeast }` where the cluster stopped counting (past 10,000 of one
 *   process in one bucket). As on Camunda 7, the range's total of a series is read first, and a
 *   series the range holds none of reads no bucket. A total the cluster stopped counting (past
 *   10,000 in the range) is its buckets' sum, since they part the range by the same windows: exact
 *   where every bucket is, else a lower bound.
 * - The end events directly in the latest version's process, from its diagram (the one XML
 *   cache): listed, each count `null`, since the contract counts no instance by the end event it
 *   reached.
 * - Its jobs without retries (#841 J5): the counted versions' process in each tenant, one count of
 *   its open jobs without retries a tenant (job-counts.ts, on its floor, as the overview and
 *   `engine_status` count the process), 0 without a read only where neither the list's row nor
 *   the versions its numbers come from show an instance with incident or an open incident, summed,
 *   `failedJobsAtLeast` where the cluster stopped counting; primary, as on Camunda 7.
 * - Its open user tasks (#841 U4): the key's process in each tenant its counted versions span, one
 *   count of the contract's open user tasks a tenant (process-open-tasks.ts), summed,
 *   `openTasksAtLeast` where the cluster stopped counting, null where a Camunda user task runs a
 *   token while the cluster lists none of the tenant's tasks (decision 13); a tenant where no
 *   version runs something is counted as `engine_status` counts a key without a running version
 *   (#941, 2026-12-15), null where the cluster lists none of its Camunda user tasks while the
 *   list's row or the versions show an open incident or an instance with incident, or a task
 *   listed shows its instances run; primary, as on Camunda 7.
 * - `null` for what the contract does not hold, each named in `unread`: the counts and durations
 *   per end event, the median and P90 (8.9's search sorts by no
 *   duration), the history's time to live and where it keeps from (not in `/v2`). Every count of a
 *   cluster is as its exporter wrote it and its secondary storage keeps it: what its retention
 *   removed is unknown, so a bucket older than that counts low and is not marked so.
 *
 * The versions, the list of processes and the counts are primary: an unknown key or tenant is
 * refused, a failed count fails the call. The diagram is an enrichment: where its read failed the
 * end events are missing, the open user tasks are judged as on a diagram that cannot tell, and the
 * answer is kept for no one. The floor (per configured engine for
 * every caller, owner decision Q9) and the build's turn are process-stats-floor.ts'.
 */

import { mapLimit } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  type DefinitionSummary,
  type InstanceCount,
  type InstanceFilter,
  IsoTimestamp,
  type ProcessRuntime,
  TenantId,
} from "@miragon/pulse-engine-core"
import { bpmnProcessNameOf, readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { bpmnProcessEndEventIds } from "../../lib/bpmn/bpmn-parse.js"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { VersionRuns } from "../../lib/engine/version-runs.js"
import type { WatchedAnswer } from "../answer-parts.js"
import { DAY_MS } from "../engine-reads.js"
import type {
  Count,
  ProcessStatsData,
  ProcessStatsUnread,
  StatsQuery,
} from "../process-stats-data.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import type { BucketRange, BucketSpan } from "../stats-buckets.js"
import { countedVersionsOf } from "./counted-versions.js"
import { enrichment, type Missed } from "./enrichment.js"
import { failedJobsOfVersions, type StatsRows } from "./job-counts.js"
import { processOpenTasks, troubledTenantsOf } from "../../lib/engine/cluster-tasks.js"
import type { ProcessTasks } from "./process-open-tasks.js"

/** What a cluster's answer leaves null, each by its path. */
const UNREAD: readonly ProcessStatsUnread[] = [
  "history.timeToLiveDays",
  "history.keptFrom",
  "buckets.endedAt",
  "endEvents.ended",
  "endEvents.durations",
  "durations",
]

/** Counts of one series asked at once, as c8-core reads its lists of processes eight at a time. */
const COUNTS_AT_ONCE = 8

const iso = (instant: number) => new Date(instant).toISOString()

/** The window of a span: from its start, inclusive, to its end, exclusive, as the contract holds. */
type Window = (span: BucketSpan) => InstanceFilter

const startedIn: Window = (span) => ({
  startedAfter: IsoTimestamp(iso(span.start)),
  startedBefore: IsoTimestamp(iso(span.end)),
})

const endedIn: Window = (span) => ({
  endedAfter: IsoTimestamp(iso(span.start)),
  endedBefore: IsoTimestamp(iso(span.end)),
})

/** A count of the contract as the answer's: exact, or a lower bound where the cluster stopped. */
const countOf = ({ count, atLeast }: InstanceCount): Exclude<Count, null> =>
  atLeast === true ? { atLeast: count } : count

/** Whether a count says for certain that there is none. */
const isNone = ({ count, atLeast }: InstanceCount) => count === 0 && atLeast !== true

/** A bucket's count of a series, unknown (null, never 0) where none was read for it. */
function countAt(counts: readonly InstanceCount[], bucket: number): Count {
  const counted = counts[bucket]
  return counted === undefined ? null : countOf(counted)
}

/** A count of the instances counted that `window` narrows. */
type CountOf = (window: InstanceFilter) => Promise<InstanceCount>

/**
 * The instances counted: the key's in every tenant, or its process's in the tenant named, by the
 * filter's own tenant (#767 B7), so a count never reads another tenant's runs of the key.
 */
function runsOf({ processDefinitionKey, tenantId }: StatsQuery): InstanceFilter {
  return {
    bpmnProcessId: BpmnProcessId(processDefinitionKey),
    ...(tenantId === undefined ? {} : { tenantId: TenantId(tenantId) }),
  }
}

/**
 * A series per bucket: one bucket is the range itself, a range the series holds none of holds none
 * in any bucket, and else each bucket is counted, a few at once.
 */
function perBucket(
  count: CountOf,
  range: BucketRange,
  total: InstanceCount,
  window: Window,
): Promise<readonly InstanceCount[]> {
  if (range.buckets.length === 1) return Promise.resolve([total])
  if (isNone(total)) return Promise.resolve(range.buckets.map(() => total))
  return mapLimit(range.buckets, COUNTS_AT_ONCE, (span) => count(window(span)))
}

/**
 * A series' total over the range: the count read where exact; where the cluster stopped counting,
 * the sum of its buckets, which part the range by the same windows: exact where every bucket is,
 * else a lower bound no less than the count read.
 */
function totalOf(total: InstanceCount, buckets: readonly InstanceCount[]): Exclude<Count, null> {
  if (total.atLeast !== true) return total.count
  const sum = buckets.reduce((counted, { count }) => counted + count, 0)
  return buckets.some(({ atLeast }) => atLeast === true)
    ? { atLeast: Math.max(total.count, sum) }
    : sum
}

/** Open root incidents, a lower bound where `incidentsAtLeast`, as engine_status words them. */
interface OpenIncidents {
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

/** Counts of open incidents summed: a lower bound where one of them is. */
function summed(counts: readonly OpenIncidents[]): OpenIncidents {
  const incidents = counts.reduce((total, { incidents: open }) => total + open, 0)
  return counts.some(({ incidentsAtLeast }) => incidentsAtLeast === true)
    ? { incidents, incidentsAtLeast: true }
    : { incidents }
}

/** The key's rows of the engine screen's list of processes, in each tenant or in the one named. */
function rowsOf(
  listed: readonly DefinitionSummary[],
  { processDefinitionKey: key, tenantId }: StatsQuery,
): DefinitionSummary[] {
  return listed.filter(
    ({ latest }) =>
      latest.bpmnProcessId === key && (tenantId === undefined || latest.tenantId === tenantId),
  )
}

/**
 * The open root incidents of what `query` counts as the engine screen's list of processes counts
 * them (D2): the key's row in each tenant, or in the tenant named, summed. Where the list, read on
 * its floor, has no row of it yet (a process deployed since), the counted versions' counts, as the
 * contract's versions count them (`listVersions`), read only then: the counted versions were read
 * with their runs alone, and the call shares their search and statistics with this read (#941).
 */
async function openIncidentsOf(
  runtime: ProcessRuntime,
  { processDefinitionKey }: StatsQuery,
  { listed, versions }: StatsRows,
): Promise<OpenIncidents> {
  if (listed.length > 0) return summed(listed)
  const counted = new Set(versions.map(({ definition }) => definition.id))
  const tenants = [...new Set(versions.map(({ definition }) => definition.tenantId))]
  const key = BpmnProcessId(processDefinitionKey)
  const lists = await Promise.all(tenants.map((tenant) => runtime.listVersions(key, tenant)))
  return summed(lists.flat().filter(({ definition }) => counted.has(definition.id)))
}

/** What holds now: the counted versions' running summed, the open incidents as `incidents` says. */
function nowOf(summaries: readonly VersionRuns[], incidents: OpenIncidents) {
  const sum = (count: (summary: VersionRuns) => number) =>
    summaries.reduce((total, summary) => total + count(summary), 0)
  return {
    running: sum(({ running }) => running),
    incidents: incidents.incidents,
    ...(incidents.incidentsAtLeast === true ? { incidentsAtLeast: true as const } : {}),
    withIncident: sum(({ withIncident }) => withIncident),
  }
}

/** The open user tasks as the answer words them: null unknown, a lower bound flagged. */
function openTasksOf(tasks: ProcessTasks) {
  if (tasks === null) return { openTasks: null }
  return tasks.atLeast === true
    ? { openTasks: tasks.count, openTasksAtLeast: true as const }
    : { openTasks: tasks.count }
}

interface EndEvent {
  readonly id: string
  readonly name: string | null
}

/** The end events directly in `key`'s process of the diagram, each with its name there. */
function endEventsOf(xml: string | null, key: string): EndEvent[] {
  if (xml === null) return []
  const names = readBpmnNames(xml).elements
  return bpmnProcessEndEventIds(xml, key).map((id) => ({
    id,
    name: Object.hasOwn(names, id) ? names[id] : null,
  }))
}

/** The range's and the last day's totals of both series, each one count. */
async function readTotals(count: CountOf, range: BucketRange, nowMs: number) {
  const whole = { start: range.from, end: range.to }
  const day = { start: nowMs - DAY_MS, end: nowMs }
  const [started, ended, startedDay, endedDay] = await Promise.all([
    count(startedIn(whole)),
    count(endedIn(whole)),
    count(startedIn(day)),
    count(endedIn(day)),
  ])
  return { started, ended, startedDay, endedDay }
}

/**
 * The answer's counts: the versions counted, the engine's list of processes (on its floor, the one
 * read the counted versions find the key's tenants in) and the totals, then each bucket beside the
 * diagram.
 */
async function readCounts(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  query: StatsQuery,
  nowMs: number,
) {
  const runs = runsOf(query)
  const count: CountOf = (window) => runtime.countInstances({ ...runs, ...window })
  const { processDefinitionKey, tenantId } = query
  const [counted, listed, totals] = await Promise.all([
    countedVersionsOf(engine, runtime, {
      processDefinitionKey,
      ...(tenantId === undefined ? {} : { tenantId }),
    }),
    readEngineProcesses(engine, { runtime }),
    readTotals(count, query.range, nowMs),
  ])
  const missed: Missed = { part: false }
  const rows: StatsRows = { listed: rowsOf(listed.definitions, query), versions: counted.summaries }
  const diagram = enrichment(diagramXmlOf(engine, counted.diagram.id, runtime), missed)
  const [xml, started, ended, failedJobs, openTasks, incidents] = await Promise.all([
    diagram,
    perBucket(count, query.range, totals.started, startedIn),
    perBucket(count, query.range, totals.ended, endedIn),
    failedJobsOfVersions({ engine, runtime }, rows),
    diagram.then((read) =>
      processOpenTasks(runtime, {
        key: processDefinitionKey,
        summaries: counted.summaries,
        diagram: { id: counted.diagram.id, xml: read },
        troubled: troubledTenantsOf(rows.listed),
      }),
    ),
    openIncidentsOf(runtime, query, rows),
  ])
  return {
    counted,
    listedAt: Math.min(listed.asOf.getTime(), failedJobs.readAt ?? Infinity),
    incidents,
    failedJobs,
    openTasks,
    totals,
    xml,
    started,
    ended,
    missed,
  }
}

/**
 * The numbers of `query` on `engine` at `nowMs`, each read anew but the list of processes, which
 * stands on its floor, and whether every part of them was read: the floor (process-stats-floor.ts)
 * keeps them for every caller, aged from the older of `nowMs` and the list's read (`asOf`), as
 * Camunda 7's age from their statistics.
 */
export async function readContractProcessStats(
  engine: ResolvedContractEngine,
  query: StatsQuery,
  nowMs: number,
): Promise<WatchedAnswer<ProcessStatsData>> {
  const { processDefinitionKey: key, range, bucket, timeZone } = query
  const read = await readCounts(engine, runtimeOf(engine), query, nowMs)
  const { counted, totals, xml } = read
  const events = endEventsOf(xml, key)
  const endedAt = Object.fromEntries(events.map(({ id }) => [id, null]))
  const value: ProcessStatsData = {
    engine: engine.engineId,
    processDefinitionKey: key,
    ...counted.tenants,
    processDefinitionName: counted.diagram.name ?? bpmnProcessNameOf(readBpmnNames(xml ?? ""), key),
    asOf: iso(Math.min(nowMs, read.listedAt)),
    versions: {
      count: counted.versions.length,
      latestVersion: counted.diagram.version,
      latestDefinitionId: counted.diagram.id,
    },
    now: {
      ...nowOf(counted.summaries, read.incidents),
      failedJobs: read.failedJobs.count,
      ...(read.failedJobs.atLeast === true ? { failedJobsAtLeast: true as const } : {}),
      ...openTasksOf(read.openTasks),
      startedLast24h: countOf(totals.startedDay),
      endedLast24h: countOf(totals.endedDay),
    },
    range: { from: iso(range.from), to: iso(range.to), bucket, timeZone },
    history: { timeToLiveDays: null, keptFrom: null, recorded: true },
    totals: {
      started: totalOf(totals.started, read.started),
      ended: totalOf(totals.ended, read.ended),
    },
    buckets: range.buckets.map((span, i) => ({
      start: iso(span.start),
      end: iso(span.end),
      started: countAt(read.started, i),
      ended: countAt(read.ended, i),
      endedAt,
    })),
    endEvents: events.map(({ id, name }) => ({
      activityId: id,
      name,
      ended: null,
      durations: null,
    })),
    durations: null,
    unread: UNREAD,
  }
  return { value, complete: !read.missed.part }
}
