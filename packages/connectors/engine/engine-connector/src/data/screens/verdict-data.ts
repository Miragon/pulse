/**
 * An engine's live verdict for the web app's engine screen and start page (D10, plan PR 21): the
 * contract's one verdict (`Verdicts` of engine-core, which c7-core's `engineVerdict` applies) over
 * the engine's open root incidents, by the deployment's thresholds (`ENGINE_HEALTH_*`), as the
 * cockpit's overview and `engine_status` decide it. The page reads it and never decides one itself.
 * Its two reads on a Camunda 7 engine, neither of them a second statistics read:
 *
 * - the root incidents of the processes are the engine screen's (its list of processes,
 *   `readEngineProcesses`, their incidents summed: the one definition statistics read with
 *   `rootIncidents=true`), on that list's floor, so the page's screen and its verdict share one
 *   read of it, whether both ask at once or the verdict after the screen, and whatever the screen
 *   read of what the engine is;
 * - the newest open incidents are the cockpit overview's scan (`scanOpenIncidents`), whose root
 *   incidents give those outside any process and the largest cause, lower bounds where it stops.
 *
 * Beside the verdict it answers the root incidents outside any process it judged (a batch's or the
 * history cleanup's failed job, which no process row counts), so the page shows them as a line of
 * their own without a read of its own (owner decision of 2026-11-26, `scanVerdict`).
 *
 * A Camunda 8 cluster's (owner decision Q1 of #767) reads the whole cluster's processes as
 * `engine_status` lists them (`wholeClusterProcesses`, owner decision B of #941): the same list of
 * processes, and past the cluster's cap of 10,000 rows, where that list fails, those c8-core read
 * with the cluster's own count of its open incidents, on the status's floor. Beside them it reads
 * the cluster's own scan of its newest incidents (`scanClusterIncidents`), which `engine_status`
 * shares, and answers the status of the one judgement `engine_status` answers (c8-core's, through
 * `judgeCluster` of lib/engine/cluster-judgement.ts), its findings in the verdict's input as there,
 * so the two judge alike whichever read is the newer, past the cap too: as exported, none (`status`
 * null) where the cluster lists no process to the server. A cluster holds no incident outside a
 * process, so it answers the verdict alone. Past the cap the web app's start page and engine screen
 * ask for it once the engine screen's figures failed there, a failure the screen's feed leads with
 * its own code (`PAST_THE_CAP`, lib/engine/runtime-errors.ts).
 *
 * The verdict stands on a floor of its own (`screen-floor.ts`), per caller on Camunda 7 and for
 * every caller on a cluster, so a page's Refresh within it reads nothing again. Its 30 s run from
 * the older of its two reads, the processes' where the screen read them before, so past the screen's
 * 30 s a Refresh reads both anew. A write on the engine drops the processes alone, so new figures
 * may stand beside the verdict until its 30 s end. A failed read fails the feed, and the page shows
 * the verdict's failure beside the figures it read apart.
 */

import type { EngineStatus, VerdictThresholds } from "@miragon/pulse-c7-core"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type {
  ResolvedContractEngine,
  ResolvedEngine,
  RuntimeEngine,
} from "../../lib/engine/resolve-engine.js"
import { judgeCluster, scannedIncidents } from "../../lib/engine/cluster-judgement.js"
import { scanClusterIncidents } from "../cluster-incident-scan.js"
import { scanOpenIncidents } from "../cluster-scan.js"
import { wholeClusterProcesses } from "../cluster-status-processes.js"
import { type ScanVerdict, scanVerdict } from "../scan-verdict.js"
import { readEngineProcesses } from "./engine-screen-data.js"
import { screenFloor } from "./screen-floor.js"

/** A cluster's verdict: `ok`, `warning`, `critical`, or none where it lists no process to the server. */
interface ClusterVerdictData {
  readonly status: EngineStatus | null
}

/**
 * The verdict feed's answer: the engine's live verdict, `ok`, `warning` or `critical`, and on a
 * Camunda 7 engine the root incidents outside any process it judged, `atLeast` where the scan stops.
 */
export type EngineVerdictData = ScanVerdict | ClusterVerdictData

const verdictFloor = screenFloor<EngineVerdictData>()

/** The verdict of a Camunda 7 engine over the engine screen's processes and the overview's scan. */
async function engineVerdictOf(engine: ResolvedEngine, thresholds: VerdictThresholds) {
  const [processes, incidents] = await Promise.all([
    readEngineProcesses(engine),
    scanOpenIncidents(engine.client),
  ])
  const ofProcesses = processes.definitions.reduce((sum, process) => sum + process.incidents, 0)
  return scanVerdict(ofProcesses, incidents, thresholds)
}

/** The verdict of a cluster over its processes as `engine_status` lists them and its scan. */
async function clusterVerdictOf(
  engine: ResolvedContractEngine,
  thresholds: VerdictThresholds,
): Promise<ClusterVerdictData> {
  const runtime = runtimeOf(engine)
  const [{ definitions, listed, openIncidents }, scan] = await Promise.all([
    wholeClusterProcesses(engine, runtime),
    scanClusterIncidents(engine, { runtime }),
  ])
  const incidents = scannedIncidents(scan)
  const judged = { definitions, keys: [], incidents, thresholds, listed, openIncidents }
  const { status } = judgeCluster(judged)
  return { status }
}

/** The verdict of `engine`: one read in the floor's 30 s, else read now. */
export function buildEngineVerdictData(
  engine: RuntimeEngine,
  thresholds: VerdictThresholds,
): Promise<EngineVerdictData> {
  return verdictFloor(engine, {}, () =>
    "client" in engine ? engineVerdictOf(engine, thresholds) : clusterVerdictOf(engine, thresholds),
  )
}
