import type { Client } from "@miragon/pulse-c7-client"
import {
  causeKeyOf,
  criticalIncidentsRule,
  DEFAULT_VERDICT_THRESHOLDS,
  type DefinitionStatisticsRow,
  elementOfActivity,
  engineDateMillis,
  isRootIncident,
  latestEngineDate,
  type VerdictThresholds,
} from "@miragon/pulse-c7-core"
import type { ClusterProcess, EngineHealthCluster, EngineHealthData } from "../view-models.js"
import {
  HOUR_MS,
  inAnyProcess,
  scanCoverage,
  scanOpenIncidents,
  UNKNOWN,
  type IncidentLike,
  type ScanCoverage,
} from "./cluster-scan.js"
import { truncateMessage } from "../lib/mcp/failure-text.js"
import {
  elementNameIn,
  fetchNamesByDefinition,
  processNameIn,
  type NamesByDefinition,
} from "./definition-info.js"
import { DAY_MS } from "./engine-reads.js"
import {
  latestNames,
  processCounts,
  processIdOf,
  processResolver,
  ProcessTally,
} from "./health-processes.js"
import { scanVerdict } from "./scan-verdict.js"
import { readStartedAndCompleted } from "./started-completed.js"
import { readStatistics } from "./statistics-floor.js"

const MAX_CLUSTERS = 6

interface ClusterAcc {
  /** c7-core's cause key (`causeKeyOf`), the cluster's route id. */
  key: string
  activityId: string
  incidentType: string
  signature: string
  count: number
  /** Its root incidents per process, a key in one tenant. */
  processes: ProcessTally
  sampleMessage: string | null
  sampleIncidentId: string
  /** Whose diagram names the activity. */
  sampleDefinitionId: string | null
  latest: string | null
}

/**
 * How the overview's `status` comes about: c7-core's verdict over the open root incidents (the
 * processes', which the view counts, and those outside any process), a call activity's copy of a
 * called instance's never.
 */
export function healthVerdictRule(t: VerdictThresholds): string {
  return `From the engine's open root incidents (a copy at a call activity never counts), read live: critical at ${criticalIncidentsRule(t)}, warning with any, else ok.`
}

interface IncidentScanAgg {
  byCluster: Map<string, ClusterAcc>
  activitySet: Set<string>
}

interface IncidentFacts {
  activityId: string
  incidentType: string
  signature: string
  /** c7-core's cause key: same activity and type but another exception is another cause. */
  clusterKey: string
  process: ClusterProcess
  ts: string
}

function deriveIncidentFacts(
  inc: IncidentLike,
  processOf: (incident: IncidentLike) => ClusterProcess,
): IncidentFacts {
  const { activityId, incidentType, signature, key } = causeKeyOf(inc)
  return {
    activityId,
    incidentType,
    signature,
    clusterKey: key,
    process: processOf(inc),
    ts: inc.incidentTimestamp ?? "",
  }
}

/**
 * The causes and the affected activities come from the processes' root incidents alone
 * (`isRootIncident`, `inAnyProcess`): a call activity's copy of a called instance's failure is that
 * failure, not a cause or an activity of its own without a message, and an incident outside any
 * process (a batch's failed job) has no activity and is the summary's line of its own. A multi-instance body's failure (`<id>#multiInstanceBody`, its own
 * job) is a cause of its own, by the id its cluster reads, at the activity it repeats
 * (`elementOfActivity`), which counts once with its items. A cause names the processes it lies in,
 * a key in two tenants as two.
 */
function clusterIncidents(
  roots: IncidentLike[],
  processOf: (incident: IncidentLike) => ClusterProcess,
): IncidentScanAgg {
  const byCluster = new Map<string, ClusterAcc>()
  const activitySet = new Set<string>()

  for (const inc of roots) {
    const facts = deriveIncidentFacts(inc, processOf)
    activitySet.add(elementOfActivity(facts.activityId))

    const acc =
      byCluster.get(facts.clusterKey) ??
      ({
        key: facts.clusterKey,
        activityId: facts.activityId,
        incidentType: facts.incidentType,
        signature: facts.signature,
        count: 0,
        processes: new ProcessTally(),
        sampleMessage: truncateMessage(inc.incidentMessage ?? null),
        sampleIncidentId: inc.id ?? "",
        sampleDefinitionId: inc.processDefinitionId ?? null,
        latest: null,
      } satisfies ClusterAcc)

    acc.count += 1
    acc.processes.add(facts.process)
    acc.latest = latestEngineDate([acc.latest, facts.ts])
    byCluster.set(facts.clusterKey, acc)
  }

  return { byCluster, activitySet }
}

/**
 * Counts are exact only as far as the scan reaches: the total when it read everything, else null.
 * Names are enrichment; the id stands in when unknown.
 */
function toClusterList(
  ranked: ClusterAcc[],
  coverage: ScanCoverage,
  display: { names: NamesByDefinition; latest: Map<string, string | null> },
): EngineHealthCluster[] {
  return ranked.map((c) => {
    const processes = c.processes.processes()
    const primary = processes.find((p) => p.processDefinitionKey !== UNKNOWN)
    const primaryKey = primary?.processDefinitionKey
    return {
      id: c.key,
      activityId: c.activityId,
      activityName: elementNameIn(display.names, c.sampleDefinitionId, c.activityId),
      incidentType: c.incidentType,
      messageSignature: c.signature,
      incidentCount: coverage.complete ? c.count : null,
      scannedIncidentCount: c.count,
      processDefinitionKeys: c.processes.keys(),
      processes,
      processDefinitionName:
        (primary ? display.latest.get(processIdOf(primary)) : null) ??
        processNameIn(display.names, c.sampleDefinitionId, primaryKey),
      representativeMessage: c.sampleMessage,
      representativeIncidentId: c.sampleIncidentId,
      latestIncident: c.latest,
    }
  })
}

function topClusters(byCluster: Map<string, ClusterAcc>): ClusterAcc[] {
  return [...byCluster.values()].sort((a, b) => b.count - a.count).slice(0, MAX_CLUSTERS)
}

/**
 * The processes' root incidents raised since `sinceMs`, where the scan holds every incident since then (it
 * reaches past it, or holds every open incident), else null: a window Camunda 7 cannot count
 * root incidents in by itself (no `/count` tells a root from a copy), so a count the scan cannot
 * vouch for is unknown, never a guess.
 */
function rootsSince(roots: IncidentLike[], coverage: ScanCoverage, sinceMs: number): number | null {
  if (!coverage.covers(sinceMs)) return null
  return roots.filter((inc) => {
    const ms = engineDateMillis(inc.incidentTimestamp)
    return ms !== null && ms >= sinceMs
  }).length
}

/**
 * The top causes, named, and the activities of every cause, from the scan's root incidents a
 * process holds: the activities are exact only when the scan read every incident, else null.
 */
async function readCauses(
  client: Client,
  roots: IncidentLike[],
  coverage: ScanCoverage,
  rows: readonly DefinitionStatisticsRow[],
): Promise<{ clusters: EngineHealthCluster[]; affectedActivities: number | null }> {
  // A bare generated definition id (long keys) carries no parseable key.
  const { byCluster, activitySet } = clusterIncidents(roots, processResolver(rows))
  const ranked = topClusters(byCluster)
  const names = await fetchNamesByDefinition(
    client,
    ranked.map((c) => c.sampleDefinitionId),
  )
  return {
    clusters: toClusterList(ranked, coverage, { names, latest: latestNames(rows) }),
    affectedActivities: coverage.complete ? activitySet.size : null,
  }
}

/**
 * Deterministic, no LLM: the widget hands each cluster to the host agent on demand. Its incident
 * counts are the processes' open ROOT incidents (owner decision D2, amended on 2026-11-19): the
 * definition statistics' (`rootIncidents=true`) summed over every process, and the scan's root
 * incidents a process holds (`inAnyProcess`) for the clusters, the affected activities and the last
 * hour, so the tile's "new in the last hour" and the activities beside it count what its open
 * incidents count. The verdict counts root incidents too (owner decision of 2026-11-20): c7-core's
 * `rootIncidentCounts` over the same statistics and the whole scan, whose root incidents outside
 * any process the summary names apart (`scanVerdict`), never in a process's count, a cause or an
 * activity (owner decision of 2026-11-26).
 */
export async function buildEngineHealthData(
  client: Client,
  engineId: string,
  thresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS,
): Promise<EngineHealthData> {
  // Deliberately NO .catch(() => []) on the verdict inputs: a down engine must
  // be a tool error, never a confident "ok" verdict. The day's started and completed instances
  // are enrichment, since history level "none" is a healthy engine. Totals come from
  // statistics; the capped scan feeds the clusters and the verdict's lower bounds.
  // The statistics are this caller's floored read (`readStatistics`), whose time `fetchedAt` names.
  const [incidents, { rows, readAt }, day] = await Promise.all([
    scanOpenIncidents(client),
    readStatistics(client),
    readStartedAndCompleted(client, Date.now() - DAY_MS),
  ])
  const nowMs = Date.now()
  const coverage = scanCoverage(incidents)
  const roots = incidents.filter((incident) => isRootIncident(incident) && inAnyProcess(incident))
  const processes = processCounts(rows)
  const { clusters, affectedActivities } = await readCauses(client, roots, coverage, rows)

  // c7-core's verdict over the open root incidents, as engine_status judges: the processes' of
  // the statistics and, of the scan, those outside any process (apart, a lower bound where it
  // stops) and the largest cause, which never raise a false "critical". Each reader words it.
  const { status, outsideAnyProcess } = scanVerdict(processes.totalIncidents, incidents, thresholds)

  return {
    status,
    statusRule: healthVerdictRule(thresholds),
    summary: {
      totalIncidents: processes.totalIncidents,
      outsideAnyProcess,
      lastHourIncidents: rootsSince(roots, coverage, nowMs - HOUR_MS),
      affectedActivities,
      affectedDefinitions: processes.affectedDefinitions,
      runningInstances: processes.runningInstances,
      totalDefinitions: processes.totalDefinitions,
      started24h: day.started,
      completed24h: day.completed,
      historyRecorded: day.historyRecorded,
    },
    clusters,
    fetchedAt: new Date(readAt).toISOString(),
    engineId,
  }
}
