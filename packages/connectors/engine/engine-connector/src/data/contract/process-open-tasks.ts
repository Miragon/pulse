/**
 * A Camunda 8 cluster's open user tasks of a process (`engine_process_stats` on it, #841 U4) and of
 * a process a status names (`engine_status` with keys, #941 call 2), by decision 13's guard, whose
 * one home is c8-core's `ProcessTasks` (lib/engine/cluster-tasks.ts, #941, owner decision of
 * 2026-12-15), which the CLI's `pulse status` runs too. The guard counts the key's process in each
 * tenant its counted versions span, the scope its jobs without retries are counted in
 * (job-counts.ts), summed, a lower bound where the cluster stopped counting one:
 *
 * - where a version of the tenant runs, one count (two requests, the Camunda user tasks' and the
 *   job-worker ones' jobs), 0 without a read where the diagram draws no user task and only its
 *   version runs; where a Camunda user task may run (the diagram draws one there, or cannot tell:
 *   unread, or a version runs that it does not draw), the cluster must list one of the tenant's
 *   tasks, its count's 0 saying it lists none, else one search of one row (two more); where it
 *   lists none, the running versions' element statistics tell whether a Camunda user task runs a
 *   token, by the rule an element is judged by (`taskKindsOf`, U3); if one does, the tenant is
 *   null, never 0 nor the job-worker tasks alone (a client without the READ_USER_TASK grant, as
 *   8.10 filters silently, or an exporter that lags);
 * - where none of its versions runs (#941, owner decision of 2026-12-15: its statistics may read no
 *   instance, as for a client without the READ_PROCESS_INSTANCE grant, while the cluster lists its
 *   tasks), what the cluster lists of the key there, judged as on a diagram and statistics that
 *   cannot tell: null where it lists none of its Camunda user tasks while an open incident or an
 *   instance with incident its rows or versions show (`troubled`), or a task listed, shows its
 *   instances run.
 *
 * A tenant null makes the process null. Every read is primary in `engine_process_stats`, as on
 * Camunda 7: a failed one fails the call. A status of named processes counts each key so
 * (`readKeyOpenTasks`, c8-core's `ofNamed`) over the server's reads: its versions in the tenants
 * its rows name (`countedVersionsIn`, so it reads no list of the whole cluster), the newest one's
 * diagram where one of them runs, through the one XML cache, an enrichment judged as a diagram that
 * cannot tell where it failed, its rows as what shows an incident; a key it lists no process of (a
 * client without the grant to read its definitions, or a key the cluster lacks) counts what the
 * cluster lists of it in every tenant, guarded alike by an open incident the status scanned of it.
 */

import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  type NamedProcess,
  namedOpenTasks,
  type ProcessTaskCount,
} from "../../lib/engine/cluster-tasks.js"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { countedVersionsIn } from "./counted-versions.js"
import { enrichment, type Missed } from "./enrichment.js"

/** A process's open user tasks: null where they could not be read (decision 13). */
export type ProcessTasks = ProcessTaskCount

/** A key's open user tasks, and whether every part of them was read (the diagram an enrichment). */
export interface KeyTasks {
  readonly tasks: ProcessTasks
  readonly complete: boolean
}

/**
 * The open user tasks of the named key's process in each tenant of its rows, as
 * `engine_process_stats` counts them without a tenant, read through the call's `runtime`; where it
 * has no row, what the cluster lists of the key in every tenant, guarded.
 */
export async function readKeyOpenTasks(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  named: NamedProcess,
): Promise<KeyTasks> {
  const missed: Missed = { part: false }
  const tasks = await namedOpenTasks(
    {
      runtime,
      versions: async (key, tenants) => (await countedVersionsIn(runtime, key, tenants)).summaries,
      diagram: (id) => enrichment(diagramXmlOf(engine, id, runtime), missed),
    },
    named,
  )
  return { tasks, complete: !missed.part }
}
