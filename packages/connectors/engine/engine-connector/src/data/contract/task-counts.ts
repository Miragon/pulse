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
 * Each stands on a floor by its filter, or its key and tenants, that every caller shares, as the
 * jobs without retries of the status's rows do (job-counts.ts), so a status asked again within its
 * 30 s, for the cluster or the same keys, reads no count anew. The status takes the counts as an
 * enrichment, so a failure leaves its tasks `null`.
 */

import type { TaskCount, TaskFilter } from "@miragon/pulse-engine-core"
import { type NamedProcess, troubledTenantsOf } from "../../lib/engine/cluster-tasks.js"
import { floor, type Reading } from "../../lib/engine/floor.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { byTenant } from "../counted-process.js"
import { type ProcessTasks, readKeyOpenTasks } from "./process-open-tasks.js"

/** What each floor holds: the whole cluster's count, or one per key a status named. */
const HOLDS = { answers: 64, callers: 1 }

/** The count of open user tasks a filter names on the cluster. */
export const countOpenTasks = floor(
  ({ runtime }: Reading<ResolvedContractEngine>, filter: TaskFilter): Promise<TaskCount> =>
    runtime.countOpenTasks(filter),
  { holds: HOLDS },
)

/**
 * The open user tasks of the key a status names, in the tenants of its rows, judged by those rows'
 * incidents beside its versions' (null where decision 13 says unknown): of the rows, their tenants
 * and which of these show an incident tell its answers apart.
 */
export const countKeyOpenTasks = floor(
  (
    { engine, runtime }: Reading<ResolvedContractEngine>,
    named: NamedProcess,
  ): Promise<ProcessTasks> => readKeyOpenTasks(engine, runtime, named),
  {
    by: ({ rows, ...named }) => ({
      ...named,
      tenants: [...new Set(rows.map(({ latest }) => latest.tenantId))].sort(byTenant),
      troubled: troubledTenantsOf(rows),
    }),
    holds: HOLDS,
  },
)
