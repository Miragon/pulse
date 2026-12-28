/**
 * The processes `engine_status` lists on a Camunda 8 cluster (owner decision 26 of #841, after
 * #876), as c8-core reads them for a status (`clusterProcessesOf`), on the server's floors:
 *
 * - a status of named processes reads only theirs, each one's versions and their statistics,
 *   kept 30 s per engine and keys for every caller (owner decision Q9 of #767) and dropped after a
 *   write on the engine, as the list of processes is;
 * - a status of the whole cluster lists the engine screen's processes (`readEngineProcesses`, on
 *   its floor); where that list stops at the cluster's cap of 10,000 rows, it lists those c8-core
 *   read past it, a lower bound (`cut`), with the cluster's own count of its open incidents, while
 *   the engine screen fails as before, that failure kept on the list's floor (Q1 of #941). Only
 *   that cut answer stands on the status's floor of its own (`keep`), 30 s per engine for every
 *   caller, so a call within it reads neither the failing list nor c8-core's again, and an answer
 *   of the list stays the list's floor's alone. The cut answer goes with that failure where the
 *   floor held it already, as with any older read under it, so the pages may be read again before
 *   the answer's own 30 s end. The web app's verdict feed judges the whole cluster's processes so
 *   too (`wholeClusterProcesses`, owner decision B of #941), so past the cap it answers the verdict
 *   `engine_status` answers, where the engine screen fails.
 *
 * A runtime that is not c8-core's (the kit's fake world in the tests) has no such read: its status
 * reads the engine screen's list, named or not, as before #876's open points were decided.
 */

import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  type ClusterProcesses,
  clusterProcessesOf,
  pastTheCap,
} from "../lib/engine/cluster-judgement.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { readEngineProcesses } from "./screens/engine-screen-data.js"
import { screenFloor } from "./screens/screen-floor.js"

/** c8-core's read of a status's processes, by the keys it names (none: the whole cluster). */
type ProcessesRead = (keys: readonly string[]) => Promise<ClusterProcesses>

const namedFloor = screenFloor<ClusterProcesses>({ dropOnWrite: true })

const wholeFloor = screenFloor<ClusterProcesses>({ keep: ({ cut }) => cut, dropOnWrite: true })

/** The whole cluster's processes: the engine screen's list, else those `read` past the cap. */
async function wholeProcesses(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  read: ProcessesRead,
): Promise<ClusterProcesses> {
  try {
    const { definitions } = await readEngineProcesses(engine, { runtime })
    return { definitions, cut: false, listed: definitions.length > 0 }
  } catch (error: unknown) {
    if (!pastTheCap(error)) throw error
    return read([])
  }
}

/**
 * The read of the processes a status of some keys (BPMN process ids, none for the whole cluster)
 * lists on the cluster `engine` through the call's `runtime`; none where `runtime` is not
 * c8-core's, whose status then reads the engine screen's list.
 */
export function statusProcessesOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
): ProcessesRead | undefined {
  const read = clusterProcessesOf(runtime)
  if (read === undefined) return undefined
  return (keys) =>
    keys.length > 0
      ? namedFloor(engine, { keys }, () => read(keys))
      : wholeFloor(engine, {}, () => wholeProcesses(engine, runtime, read))
}

/**
 * The whole cluster's processes `engine_status` lists on `engine` through the call's `runtime`, for
 * the verdict feed: c8-core's read on the status's floor, else, where `runtime` is not c8-core's,
 * the engine screen's list, as c8-core's status reads them (`ClusterStatus`).
 */
export async function wholeClusterProcesses(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
): Promise<ClusterProcesses> {
  const read = statusProcessesOf(engine, runtime)
  if (read !== undefined) return read([])
  const { definitions } = await readEngineProcesses(engine, { runtime })
  return { definitions, cut: false, listed: definitions.length > 0 }
}
