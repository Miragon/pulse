/**
 * A Camunda 8 cluster's open user tasks as `engine_status` counts them (#841, slice U4): one of the
 * contract's counts of its open user tasks (`countOpenTasks`, the Camunda user tasks and, through
 * c8-core's count of their jobs, the job-worker ones) of the whole cluster or of a named key in
 * every tenant, which c8-core asks and sums (`StatusTasks`, through lib/engine/cluster-judgement.ts).
 * Each count stands on a floor of 30 s per engine and filter that every caller shares (owner
 * decision Q9 of #767: every caller reads a cluster through the server's one client), keyed on the
 * engine's backend (`runtimeEngineKey`), as the jobs without retries of the status's rows are
 * (job-counts.ts), so a status asked again within 30 s, for the cluster or the same key, reads no
 * count anew. A failed count is kept for no one; the status takes the counts as an enrichment, so
 * a failure leaves its tasks `null`.
 */

import type { ProcessRuntime, TaskCount, TaskFilter } from "@miragon/pulse-engine-core"
import { createOwnerCache, runtimeEngineKey } from "../../lib/engine/per-engine.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { SCREEN_FLOOR_MS } from "../screens/screen-floor.js"

/**
 * Counts an engine keeps, the whole cluster's and one per key a status named; past it the least
 * recently used one goes.
 */
const COUNTS_PER_ENGINE = 64

/**
 * One count of open user tasks, kept SCREEN_FLOOR_MS per engine and filter for every caller, or
 * until a write tool answered on the engine (`dropOnWrite`).
 */
const countFloor = createOwnerCache<TaskCount>({
  maxEntries: COUNTS_PER_ENGINE,
  maxCallers: 1,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  shared: true,
  dropOnWrite: true,
})

/** What a status's counts read through: the engine, and the call's one runtime. */
interface TaskCountsCall {
  readonly engine: ResolvedContractEngine
  readonly runtime: ProcessRuntime
}

/** The count `filter` names on the call's engine, on its floor, read through a part of the call. */
export function countOpenTasks(
  { engine, runtime }: TaskCountsCall,
  filter: TaskFilter,
): Promise<TaskCount> {
  return countFloor(runtimeEngineKey(engine), JSON.stringify(filter), () =>
    partOf(engine, runtime).countOpenTasks(filter),
  )
}
