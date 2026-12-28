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
 *   that cut answer stands on the status's floor of its own, 30 s per engine for every caller, so a
 *   call while both stand reads neither the failing list nor c8-core's again, and an answer of the
 *   list stays the list's floor's alone. The web app's verdict feed judges the whole cluster's
 *   processes so too (owner decision B of #941), so past the cap it answers the verdict
 *   `engine_status` answers, where the engine screen fails.
 *
 * A runtime that is not c8-core's (the kit's fake world in the tests) has no such read: its status
 * reads the engine screen's list, named or not, as before #876's open points were decided.
 */

import {
  type ClusterProcesses,
  clusterProcessesOf,
  pastTheCap,
} from "../lib/engine/cluster-judgement.js"
import { floor, type Reading } from "../lib/engine/floor.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { readEngineProcesses } from "./screens/engine-screen-data.js"

/** The engine screen's list of processes, as a status lists them. */
async function listedOf(engine: ResolvedContractEngine): Promise<ClusterProcesses> {
  const { definitions } = await readEngineProcesses(engine)
  return { definitions, cut: false, listed: definitions.length > 0 }
}

/** The floor of c8-core's read, by the keys it names; none, those it reads past the cap. */
const processesFloor = floor(
  async ({ engine, runtime }: Reading<ResolvedContractEngine>, keys: readonly string[]) =>
    (await clusterProcessesOf(runtime)?.(keys)) ?? listedOf(engine),
)

/**
 * The processes a status of `keys` (BPMN process ids, none for the whole cluster) lists on the
 * cluster `engine`; the verdict feed judges the whole cluster's.
 */
export async function statusProcessesOf(
  engine: ResolvedContractEngine,
  keys: readonly string[],
): Promise<ClusterProcesses> {
  if (keys.length > 0) return processesFloor(engine, keys)
  try {
    return await listedOf(engine)
  } catch (error: unknown) {
    if (!pastTheCap(error)) throw error
    return processesFloor(engine, [])
  }
}
