/**
 * A Camunda 8 cluster's jobs without retries per process (#841, slice J5): the cluster's open jobs
 * whose retries ran out (engine-core's `countJobs` with `withoutRetries`, J3), each such job holding
 * an open incident, so a count overlaps the incidents and is never summed into them. A process is a
 * key in its tenant, its count one of the contract's counts of its jobs, as c8-core counts them for
 * the status (`FailedJobs`, through lib/engine/cluster-judgement.ts): eight at once, and 0 without
 * a read only for a process whose row shows neither an instance with incident nor an open incident,
 * the row a surface counts the process's incidents by (the overview's and the status's raised by
 * the cluster's scan of its newest incidents, or the status's with keys by each key's scan, the
 * process view's by the scan of its key, `engine_process_stats`' the list's row and the versions),
 * so no row says an open incident beside a 0 it never read; a count the cluster stopped at (past
 * 10,000 on Elasticsearch) is a lower bound.
 *
 * Each count stands on the floor of 30 s per engine and filter, which every caller shares (owner
 * decision Q9 of #767: every caller reads a cluster through the server's one client), keyed on the
 * engine's backend (`runtimeEngineKey`), so the overview's and `engine_status`'s rows, the process
 * view and `engine_process_stats` read one count of a process in those 30 s and give the same
 * number wherever their rows agree. The floor keeps a count per process asked, however many are in
 * trouble at once (a screen's floor keeps 256 answers per engine, and past them a walk over the
 * processes would evict each count before the next view asks it), and its counts past their 30 s
 * go as it keeps another, once in 30 s at most (per-engine.ts, `dropExpired`), so as it keeps a
 * count it holds only those read in about the minute before, and an idle floor holds its last
 * counts until it keeps one again. A failed count is kept for no one, so no answer on the floor
 * misses a part: each read is one count, aged from its own read. Where a surface takes them as an
 * enrichment (the overview's and the status's rows, the process view), a failed count leaves them
 * null; in `engine_process_stats` they are primary, as on Camunda 7.
 */

import {
  BpmnProcessId,
  type DefinitionSummary,
  type JobCount,
  type JobFilter,
  type ProcessRuntime,
  TenantId,
} from "@miragon/pulse-engine-core"
import {
  type CountedProcess,
  countFailedJobsOf,
  failedJobsFilterOf,
  sumJobCounts,
} from "../../lib/engine/cluster-judgement.js"
import { createOwnerCache, runtimeEngineKey } from "../../lib/engine/per-engine.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { VersionRuns } from "../../lib/engine/version-runs.js"
import { SCREEN_FLOOR_MS } from "../screens/screen-floor.js"

/** A count as its floor keeps it: with when its read was sent, which a view names as its time. */
interface ReadCount extends JobCount {
  readonly readAt: number
}

/** A count with when its read was sent, where one was sent (none for a count of 0 unread). */
type TimedCount = JobCount & { readonly readAt?: number }

/**
 * One count of a process's jobs without retries, kept SCREEN_FLOOR_MS per engine and filter for
 * every caller, with no bound on the processes: its expired counts go (`ttlMs`), and every count
 * goes after a write tool answered on the engine (`dropOnWrite`).
 */
const countFloor = createOwnerCache<ReadCount>({
  maxEntries: Infinity,
  maxCallers: 1,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  shared: true,
  dropOnWrite: true,
})

/** What a cluster's counts read through: the engine, and the call's one runtime. */
interface JobCountsCall {
  readonly engine: ResolvedContractEngine
  readonly runtime: ProcessRuntime
}

/** The count `filter` names on the call's engine, on its floor, read through a part of the call. */
export function countFailedJobs(
  { engine, runtime }: JobCountsCall,
  filter: JobFilter,
): Promise<ReadCount> {
  return countFloor(runtimeEngineKey(engine), JSON.stringify(filter), async () => {
    const readAt = Date.now()
    return { ...(await partOf(engine, runtime).countJobs(filter)), readAt }
  })
}

/**
 * The jobs without retries of each of `processes` (a key in its tenant each, as the surface's rows
 * count it), in their order; a failed count fails them all.
 */
export function failedJobsOf(
  call: JobCountsCall,
  processes: readonly CountedProcess[],
): Promise<TimedCount[]> {
  return countFailedJobsOf(processes, (filter) => countFailedJobs(call, filter))
}

/** The process the cockpit's process view shows: its key in its tenant, null for none. */
interface ShownProcess {
  readonly key: string
  readonly tenantId: string | null
}

/**
 * The jobs without retries of the process the cockpit's process view shows: by its row of the list
 * of processes where the list holds it, raised by the scan of its own key's incidents (`judged`;
 * the overview raises its rows by the cluster's scan of its newest), else one count (the list lags
 * behind a process deployed since); with the time of the count's read where one was read.
 */
export async function failedJobsOfProcess(
  call: JobCountsCall,
  { key, tenantId }: ShownProcess,
  judged: DefinitionSummary | undefined,
): Promise<TimedCount> {
  if (judged !== undefined) {
    const [counted] = await failedJobsOf(call, [judged])
    return counted ?? { count: 0 }
  }
  const tenant = tenantId === null ? null : TenantId(tenantId)
  return countFailedJobs(
    call,
    failedJobsFilterOf({ bpmnProcessId: BpmnProcessId(key), tenantId: tenant }),
  )
}

/**
 * What `sources` hold in each tenant, the process of its first one: summed, only to tell whether a
 * tenant may hold a job without retries (`FailedJobs.mayHold`), never shown.
 */
function byTenant(sources: readonly CountedProcess[]): CountedProcess[] {
  const tenants = new Map<string | null, CountedProcess>()
  for (const { latest, withIncident, incidents } of sources) {
    const known = tenants.get(latest.tenantId)
    tenants.set(latest.tenantId, {
      latest: known?.latest ?? latest,
      withIncident: (known?.withIncident ?? 0) + withIncident,
      incidents: (known?.incidents ?? 0) + incidents,
    })
  }
  return [...tenants.values()]
}

/** What `engine_process_stats` counts its open incidents and instances with incident by. */
export interface StatsRows {
  /** The key's rows of the engine screen's list of processes, in its tenants or the one named. */
  readonly listed: readonly DefinitionSummary[]
  /** The counted versions, with their running instances and those with an incident. */
  readonly versions: readonly VersionRuns[]
}

/**
 * The jobs without retries the counted versions hold (`engine_process_stats`): the process's in
 * each tenant they span, one count a tenant, eight at once, summed, a lower bound where one is,
 * with the time of the oldest count read; 0 without a read only where neither the list's row of a
 * tenant nor its versions, whose counts the answer shows beside it (its open incidents and its
 * instances with incident), show an instance with incident or an open incident. A version shows an
 * open incident only beside an instance with incident (c8-core counts a version's open incidents
 * only where it runs one), so its instances with incident tell alone, and its open incidents are
 * not read for it (#941). A failed count fails the call.
 */
export async function failedJobsOfVersions(
  call: JobCountsCall,
  { listed, versions }: StatsRows,
): Promise<TimedCount> {
  const sources: CountedProcess[] = [
    ...listed,
    ...versions.map(({ definition, withIncident }) => ({
      latest: definition,
      withIncident,
      incidents: 0,
    })),
  ]
  const counts = await failedJobsOf(call, byTenant(sources))
  const read = counts.flatMap(({ readAt }) => (readAt === undefined ? [] : [readAt]))
  const summed = sumJobCounts(counts)
  return read.length === 0 ? summed : { ...summed, readAt: Math.min(...read) }
}

/** Counts summed: a lower bound where one of them is. */
export const summedJobs: (counts: readonly JobCount[]) => JobCount = sumJobCounts
