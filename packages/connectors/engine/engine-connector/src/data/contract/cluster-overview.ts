/**
 * The cockpit overview's processes of a Camunda 8 cluster (#767, slice C2; owner decision Q4 a):
 * the engine screen's list of processes (`readEngineProcesses`, on its floor), the numbers the web
 * app's engine screen shows (D2), as the overview's table: a process a key in one tenant, its
 * running instances and its open incidents over every version (a cluster copies none), at least
 * that many where the cluster stopped counting, the most incidents first, then the most running,
 * then the screens' order. Failed jobs and incidents by type are null: a cluster counts neither
 * (a job without retries raises an incident, which counts). The list and the cluster's one scan of
 * its newest incidents (`scanClusterIncidents`, which the health reads too) stand on floors of
 * their own, and a cluster's searches lag, so the rows and the total count as the health's
 * judgement does (c8-core's, through `judgeCluster` of lib/engine/cluster-judgement.ts): a process
 * at least the incidents the scan holds of it, and the total those of a process the list lacks yet
 * besides, each a lower bound then, so neither the table nor a landing row says fewer incidents
 * than the verdict beside it.
 * Where the cluster lists no process to the server (none deployed, or a client without read
 * rights) its list says nothing, so neither do its totals (`UNLISTED`, null), as its health judges
 * none (cluster-health.ts).
 */

import type { DefinitionSummary, VerdictThresholds } from "@miragon/pulse-engine-core"
import { judgeCluster } from "../../lib/engine/cluster-judgement.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { CockpitDashboardData, DefinitionStat } from "../../view-models.js"
import { scanClusterIncidents } from "../cluster-incident-scan.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"

/** The totals of a cluster that lists no process to the server: none says anything. */
const UNLISTED: CockpitDashboardData["summary"] = {
  totalDefinitions: null,
  totalRunningInstances: null,
  totalFailedJobs: null,
  totalIncidents: null,
}

/** A process of the list as the overview's row. */
function rowOf(process: DefinitionSummary, sharesKey: boolean): DefinitionStat {
  const { latest, running, incidents, incidentsAtLeast } = process
  return {
    id: latest.id,
    key: latest.bpmnProcessId,
    ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
    ...(sharesKey ? { sharesKey: true as const } : {}),
    name: latest.name ?? null,
    latestVersion: latest.version,
    instances: running,
    failedJobs: null,
    incidents: null,
    incidentCount: incidents,
    ...(incidentsAtLeast === true ? { incidentCountAtLeast: true as const } : {}),
  }
}

/**
 * The overview's processes of the cluster `engine`, counted as the health judges by `thresholds`,
 * read at `now` on the engine screen's and the scan's floors, through one runtime a call.
 */
export async function buildClusterOverviewData(
  engine: ResolvedContractEngine,
  thresholds: VerdictThresholds,
  now: () => Date = () => new Date(),
): Promise<CockpitDashboardData> {
  const runtime = runtimeOf(engine)
  const [{ definitions }, scan] = await Promise.all([
    readEngineProcesses(engine, { now, runtime }),
    scanClusterIncidents(engine, { runtime }),
  ])
  if (definitions.length === 0) {
    return { summary: UNLISTED, definitions: [], engineId: engine.engineId }
  }
  const { inScope, counts } = judgeCluster({
    definitions,
    keys: [],
    incidents: scan.items,
    thresholds,
  })
  const ofKey = new Map<string, number>()
  for (const { latest } of inScope) {
    ofKey.set(latest.bpmnProcessId, (ofKey.get(latest.bpmnProcessId) ?? 0) + 1)
  }
  // Stable: the list's own order (the screens') among equals.
  const rows = inScope
    .map((process) => rowOf(process, (ofKey.get(process.latest.bpmnProcessId) ?? 0) > 1))
    .sort(
      (left, right) =>
        (right.incidentCount ?? 0) - (left.incidentCount ?? 0) || right.instances - left.instances,
    )
  return {
    summary: {
      totalDefinitions: rows.length,
      totalRunningInstances: rows.reduce((sum, { instances }) => sum + instances, 0),
      totalFailedJobs: null,
      totalIncidents: counts.openRootIncidents,
      ...(counts.atLeast ? { totalIncidentsAtLeast: true as const } : {}),
    },
    definitions: rows,
    engineId: engine.engineId,
  }
}
