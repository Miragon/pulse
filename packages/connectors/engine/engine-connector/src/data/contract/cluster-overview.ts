/**
 * The cockpit overview's processes of a Camunda 8 cluster (#767, slice C2; owner decision Q4 a):
 * the engine screen's list of processes (`readEngineProcesses`, on its floor), the numbers the web
 * app's engine screen shows (D2), as the overview's table: a process a key in one tenant, its
 * running instances and its open incidents over every version (a cluster copies none), at least
 * that many where the cluster stopped counting, the most incidents first, then the most running,
 * then the screens' order. Its jobs without retries are counted per process (job-counts.ts, #841
 * J5): a process whose row, counted with the scan, shows an instance with incident or an open
 * incident one count, eight at once, else 0 without a read, each on its floor; a lower bound where
 * the cluster stopped counting, and an enrichment, so where a count failed every row's and the
 * total are null, never 0. Incidents by type are null: a cluster
 * counts none by type. The list and the cluster's one scan of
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

import type {
  DefinitionSummary,
  JobCount,
  ProcessRuntime,
  VerdictThresholds,
} from "@miragon/pulse-engine-core"
import { judgeCluster, scannedIncidents } from "../../lib/engine/cluster-judgement.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { CockpitDashboardData, DefinitionStat } from "../../view-models.js"
import { scanClusterIncidents } from "../cluster-incident-scan.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import { enrichment } from "./enrichment.js"
import { failedJobsOf, summedJobs } from "./job-counts.js"

/** The totals of a cluster that lists no process to the server: none says anything. */
const UNLISTED: CockpitDashboardData["summary"] = {
  totalDefinitions: null,
  totalRunningInstances: null,
  totalFailedJobs: null,
  totalIncidents: null,
}

/** A process of the list as the overview's row, its jobs without retries `failed` (null: unread). */
function rowOf(
  process: DefinitionSummary,
  sharesKey: boolean,
  failed: JobCount | null,
): DefinitionStat {
  const { latest, running, incidents, incidentsAtLeast } = process
  return {
    id: latest.id,
    key: latest.bpmnProcessId,
    ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
    ...(sharesKey ? { sharesKey: true as const } : {}),
    name: latest.name ?? null,
    latestVersion: latest.version,
    instances: running,
    failedJobs: failed?.count ?? null,
    ...(failed?.atLeast === true ? { failedJobsAtLeast: true as const } : {}),
    incidents: null,
    incidentCount: incidents,
    ...(incidentsAtLeast === true ? { incidentCountAtLeast: true as const } : {}),
  }
}

/** The total of the rows' jobs without retries: null where unread, a lower bound where one is. */
function failedTotalOf(
  failed: readonly JobCount[] | null,
): Pick<CockpitDashboardData["summary"], "totalFailedJobs" | "totalFailedJobsAtLeast"> {
  if (failed === null) return { totalFailedJobs: null }
  const { count, atLeast } = summedJobs(failed)
  return atLeast === true
    ? { totalFailedJobs: count, totalFailedJobsAtLeast: true }
    : { totalFailedJobs: count }
}

/** How the overview is read: when it began, and the runtime of the call where it holds one. */
interface OverviewRead {
  readonly now?: () => Date
  /** The call's runtime, which its other reads share (the cockpit's start, the health beside it). */
  readonly runtime?: ProcessRuntime
}

/**
 * The overview's processes of the cluster `engine`, counted as the health judges by `thresholds`,
 * read at `now` on the engine screen's and the scan's floors, through a part of the call's
 * `runtime` where it names one, else through one runtime of its own.
 */
export async function buildClusterOverviewData(
  engine: ResolvedContractEngine,
  thresholds: VerdictThresholds,
  { now = () => new Date(), runtime: call }: OverviewRead = {},
): Promise<CockpitDashboardData> {
  const runtime = partOf(engine, call)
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
    incidents: scannedIncidents(scan),
    thresholds,
  })
  const ofKey = new Map<string, number>()
  for (const { latest } of inScope) {
    ofKey.set(latest.bpmnProcessId, (ofKey.get(latest.bpmnProcessId) ?? 0) + 1)
  }
  const failed = await enrichment(failedJobsOf({ engine, runtime }, inScope), { part: false })
  // Stable: the list's own order (the screens') among equals.
  const rows = inScope
    .map((process, i) =>
      rowOf(process, (ofKey.get(process.latest.bpmnProcessId) ?? 0) > 1, failed?.[i] ?? null),
    )
    .sort(
      (left, right) =>
        (right.incidentCount ?? 0) - (left.incidentCount ?? 0) || right.instances - left.instances,
    )
  return {
    summary: {
      totalDefinitions: rows.length,
      totalRunningInstances: rows.reduce((sum, { instances }) => sum + instances, 0),
      ...failedTotalOf(failed),
      totalIncidents: counts.openRootIncidents,
      ...(counts.atLeast ? { totalIncidentsAtLeast: true as const } : {}),
    },
    definitions: rows,
    engineId: engine.engineId,
  }
}
