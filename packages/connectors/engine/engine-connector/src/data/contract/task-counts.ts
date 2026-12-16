/**
 * A Camunda 8 cluster's open user tasks as `engine_status` counts them (#841, slice U4), which
 * c8-core asks and sums (`StatusTasks`, through lib/engine/cluster-judgement.ts):
 *
 * - of the whole cluster, one of the contract's counts of its open user tasks (`countOpenTasks`,
 *   the Camunda user tasks and, through c8-core's count of their jobs, the job-worker ones), the
 *   tasks it lists to the server, with no guard: decision 13 would read every running process's
 *   versions to tell;
 * - of each named key (#941 call 2), the key's open user tasks as `engine_process_stats` counts
 *   them (`readKeyOpenTasks`, process-open-tasks.ts, c8-core's guard of decision 13, which the
 *   CLI's `pulse status` runs over its own reads, #941), in the tenants the
 *   status's rows name it in: null where a Camunda user task runs and the cluster lists none of
 *   the tenant's tasks (a client without the READ_USER_TASK grant, or an exporter that lags), never
 *   a count that leaves them out, which c8-core names in `unread`; a tenant whose versions run
 *   nothing counts what the cluster lists of the key there, as `engine_process_stats` counts it,
 *   null where none of its Camunda user tasks is listed while its row shows an open incident or a
 *   task listed shows its instances run; a key without a row counts so what the cluster lists of
 *   it in every tenant, by an open incident the status scanned of it.
 *
 * Each stands on a floor of 30 s per engine and filter, or key and tenants, that every caller
 * shares (owner decision Q9 of #767: every caller reads a cluster through the server's one
 * client), keyed on the engine's backend (`runtimeEngineKey`), as the jobs without retries of the
 * status's rows are (job-counts.ts), so a status asked again within 30 s, for the cluster or the
 * same keys, reads no count anew. A failed count is kept for no one, nor a key's count whose
 * diagram read failed; the status takes the counts as an enrichment, so a failure leaves its tasks
 * `null`.
 */

import type {
  DefinitionSummary,
  ProcessRuntime,
  TaskCount,
  TaskFilter,
} from "@miragon/pulse-engine-core"
import { createOwnerCache, runtimeEngineKey } from "../../lib/engine/per-engine.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { SCREEN_FLOOR_MS } from "../screens/screen-floor.js"
import { byTenant } from "../counted-process.js"
import { troubledTenantsOf } from "../../lib/engine/cluster-tasks.js"
import { type KeyTasks, type ProcessTasks, readKeyOpenTasks } from "./process-open-tasks.js"

/**
 * Counts an engine keeps, the whole cluster's and one per key a status named; past it the least
 * recently used one goes.
 */
const COUNTS_PER_ENGINE = 64

/** How each floor keeps its counts: SCREEN_FLOOR_MS per engine for every caller. */
const FLOOR = {
  maxEntries: COUNTS_PER_ENGINE,
  maxCallers: 1,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  shared: true,
  dropOnWrite: true,
} as const

/**
 * One count of open user tasks, kept SCREEN_FLOOR_MS per engine and filter for every caller, or
 * until a write tool answered on the engine (`dropOnWrite`).
 */
const countFloor = createOwnerCache<TaskCount>(FLOOR)

/** One key's open user tasks, kept as the counts are, unless its diagram read failed. */
const keyFloor = createOwnerCache<KeyTasks>({ ...FLOOR, keep: ({ complete }) => complete })

/** What a status's counts read through: the engine, and the call's one runtime. */
interface TaskCountsCall {
  readonly engine: ResolvedContractEngine
  readonly runtime: ProcessRuntime
}

/**
 * A key a status names, as c8-core hands it (`NamedProcess`): its rows of every tenant, and whether
 * the status scanned an open incident of it.
 */
interface NamedKey {
  readonly key: string
  readonly rows: readonly DefinitionSummary[]
  readonly incidents: boolean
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

/**
 * The open user tasks of the named key on the call's engine in the tenants of its rows of the
 * status, judged by those rows' incidents beside its versions', on their floor, read through a part
 * of the call: null where decision 13 says unknown.
 */
export async function countKeyOpenTasks(
  { engine, runtime }: TaskCountsCall,
  { key, rows, incidents }: NamedKey,
): Promise<ProcessTasks> {
  const tenants = [...new Set(rows.map(({ latest }) => latest.tenantId))].sort(byTenant)
  const scope = { key, tenants, troubled: troubledTenantsOf(rows), incidents }
  const { tasks } = await keyFloor(runtimeEngineKey(engine), JSON.stringify(scope), () =>
    readKeyOpenTasks(engine, partOf(engine, runtime), { key, rows, incidents }),
  )
  return tasks
}
