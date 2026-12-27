/**
 * The cockpit overview's health of a Camunda 8 cluster (#767, slice C2; owner decision Q1 b): the
 * one judgement that `engine_status` and the web app's verdict answer (c8-core's, through
 * `judgeCluster` of lib/engine/cluster-judgement.ts), over the engine screen's list of processes
 * (`readEngineProcesses`) and the cluster's one scan of its newest incidents
 * (`scanClusterFiltered`), each on its floor, so the overview judges and counts as they do:
 *
 * - `status`: the contract's verdict, as exported; none (null) where the cluster lists no process
 *   to the server, whose counts then say nothing either: each is null (`UNJUDGED`), never a 0;
 * - `totalIncidents`: the processes' open incidents (a cluster copies none), each at least the
 *   incidents scanned of it, a lower bound where one is (`atLeast`); the processes that hold one,
 *   those the scan holds of a process the list lacks among them; running instances and processes
 *   as the list counts them;
 * - the causes (cluster-causes.ts), the affected activities and the last hour from the scan: the
 *   activities only where it holds every open incident, the last hour, the one before the scan
 *   began, where it reaches back so far (it reads the newest first); the incidents of a version
 *   the cluster no longer answers count in each as in the judgement (owner decision 25 of #841,
 *   `scannedIncidents`), and the processes that hold one are among the affected;
 * - `started24h` and `completed24h`: the contract's counts in the last 24 hours (B3: started, and
 *   ended, completed or terminated, as Camunda 7's history counts them), a lower bound where the
 *   cluster stopped counting; enrichment, null where a count failed;
 * - `outsideAnyProcess` none: a cluster raises every incident in a process instance;
 *   `historyRecorded` null, since no cluster is asked.
 *
 * It stands on a floor of 30 s for every caller (owner decision Q9, `screenFloor`), unless a part
 * is missing (a failed count or name), until a write on the cluster (`dropOnWrite`, as Camunda 7's
 * health), and is as old as the older of its list of processes and its scan, which it names
 * (`fetchedAt`) and ages from (`readAt`).
 */

import {
  type DefinitionSummary,
  type InstanceCount,
  IsoTimestamp,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { criticalIncidentsRule, type VerdictThresholds } from "@miragon/pulse-c7-core"
import {
  type ClusterJudgement,
  judgeCluster,
  type ScannedIncident,
  scannedIncidents,
} from "../../lib/engine/cluster-judgement.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { EngineHealthData } from "../../view-models.health.js"
import { type ClusterIncidentScan, scanClusterFiltered } from "../cluster-incident-scan.js"
import { HOUR_MS } from "../cluster-scan.js"
import { DAY_MS } from "../engine-reads.js"
import { processIdOf } from "../health-processes.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import { screenFloor } from "../screens/screen-floor.js"
import { clusterCauses, processOfVersion } from "./cluster-causes.js"
import { enrichment, type Missed } from "./enrichment.js"

/** How the overview of a cluster decides its `status`, in words, by `thresholds`. */
function clusterHealthRule(thresholds: VerdictThresholds): string {
  return (
    `From the cluster's open incidents as exported (a cluster copies none, and its searches lag ` +
    `behind it): critical at ${criticalIncidentsRule(thresholds)}, warning with any, else ok; ` +
    "null where it lists no process to the server, none deployed or a client without read rights."
  )
}

/** A health and whether a part of it is missing, which the floor then keeps for no one. */
interface Built {
  readonly health: EngineHealthData
  readonly complete: boolean
}

const healthFloor = screenFloor<Built>({
  keep: ({ complete }) => complete,
  // The health's time is its older read's (`fetchedAt`): it ages with that read.
  readAt: ({ health }) => Date.parse(health.fetchedAt),
  dropOnWrite: true,
})

/** The instant of an incident. */
const at = (incident: ScannedIncident) => Date.parse(incident.createdAt)

/** The `incidents` raised since `since`, where their scan reaches back so far; else unknown. */
function raisedSince(
  incidents: readonly ScannedIncident[],
  truncated: boolean,
  since: number,
): number | null {
  const oldest = Math.min(...incidents.map(at))
  return !truncated || oldest < since ? incidents.filter((item) => at(item) >= since).length : null
}

/** The count of `count`, or none where its read failed. */
const valueOf = (count: InstanceCount | null) => (count === null ? null : count.count)

/** The instances started and ended in the last 24 hours before `nowMs`. */
async function dayCounts(runtime: ProcessRuntime, nowMs: number, missed: Missed) {
  const since = IsoTimestamp(new Date(nowMs - DAY_MS).toISOString())
  const [started, ended] = await Promise.all([
    enrichment(runtime.countInstances({ startedAfter: since }), missed),
    enrichment(runtime.countInstances({ endedAfter: since }), missed),
  ])
  return { started, ended }
}

/**
 * The summary of a cluster that lists no process to the server, none deployed or a client without
 * read rights: no count says anything (as `engine_status` answers no total there), but the
 * incidents outside any process, which a cluster raises none of.
 */
const UNJUDGED: EngineHealthData["summary"] = {
  totalIncidents: null,
  outsideAnyProcess: { count: 0, atLeast: false },
  lastHourIncidents: null,
  affectedActivities: null,
  affectedDefinitions: null,
  runningInstances: null,
  totalDefinitions: null,
  started24h: null,
  completed24h: null,
  historyRecorded: null,
}

/** The counts of the summary that are lower bounds; none where every one is exact. */
function lowerBounds(
  incidents: boolean,
  started: InstanceCount | null,
  ended: InstanceCount | null,
): Pick<EngineHealthData["summary"], "atLeast"> {
  const atLeast = [
    ...(incidents ? (["totalIncidents"] as const) : []),
    ...(started?.atLeast === true ? (["started24h"] as const) : []),
    ...(ended?.atLeast === true ? (["completed24h"] as const) : []),
  ]
  return atLeast.length > 0 ? { atLeast } : {}
}

/**
 * What a judged cluster's summary counts: its judgement, its scan, when that began and its
 * incidents, those of versions gone among them, its processes and its day.
 */
interface Judged {
  readonly judged: ClusterJudgement
  readonly scan: ClusterIncidentScan
  readonly scannedAt: Date
  readonly incidents: readonly ScannedIncident[]
  readonly definitions: readonly DefinitionSummary[]
  readonly day: Awaited<ReturnType<typeof dayCounts>>
}

/** The summary of a judged cluster; `UNJUDGED` where it has no verdict. */
function summaryOf({ judged, scan, scannedAt, incidents, definitions, day }: Judged) {
  if (judged.status === null) return UNJUDGED
  const affected = new Set(
    [
      ...judged.inScope.filter(({ incidents: open }) => open > 0).map(({ latest }) => latest),
      ...incidents.map(({ definition }) => definition),
    ].map((version) => processIdOf(processOfVersion(version))),
  )
  return {
    totalIncidents: judged.counts.openRootIncidents,
    ...lowerBounds(judged.counts.atLeast, day.started, day.ended),
    outsideAnyProcess: { count: 0, atLeast: false },
    lastHourIncidents: raisedSince(incidents, scan.truncated, scannedAt.getTime() - HOUR_MS),
    affectedActivities: scan.truncated
      ? null
      : new Set(incidents.map(({ elementId }) => elementId)).size,
    affectedDefinitions: affected.size,
    runningInstances: definitions.reduce((sum, { running }) => sum + running, 0),
    totalDefinitions: definitions.length,
    started24h: valueOf(day.started),
    completed24h: valueOf(day.ended),
    historyRecorded: null,
  }
}

/** How the health is read: when it began, and the runtime of the call where it holds one. */
interface HealthRead {
  readonly now?: () => Date
  /** The call's runtime, which its other reads share (the cockpit's start, the overview beside it). */
  readonly runtime?: ProcessRuntime
}

async function build(
  engine: ResolvedContractEngine,
  thresholds: VerdictThresholds,
  { now = () => new Date(), runtime: call }: HealthRead,
): Promise<Built> {
  const runtime = partOf(engine, call)
  const nowMs = now().getTime()
  const missed: Missed = { part: false }
  // The day's counts, which the health does without, ask first: where the parts share a read that
  // fails (the cluster's version), they fail, and the processes and the scan, which waited on that
  // read, read it once themselves (`partOf`).
  const [day, { asOf, definitions }, { scan, asOf: scannedAt }] = await Promise.all([
    dayCounts(runtime, nowMs, missed),
    readEngineProcesses(engine, { now, runtime }),
    scanClusterFiltered(engine, {}, { now, runtime }),
  ])
  const incidents = scannedIncidents(scan)
  const judged = judgeCluster({ definitions, keys: [], incidents, thresholds })
  const clusters = await clusterCauses(
    engine,
    runtime,
    { scanned: incidents, whole: !scan.truncated, definitions },
    missed,
  )
  const health: EngineHealthData = {
    status: judged.status,
    statusRule: clusterHealthRule(thresholds),
    summary: summaryOf({ judged, scan, scannedAt, incidents, definitions, day }),
    clusters,
    fetchedAt: new Date(Math.min(asOf.getTime(), scannedAt.getTime())).toISOString(),
    engineId: engine.engineId,
  }
  return { health, complete: !missed.part }
}

/**
 * The overview's health of the cluster `engine` by `thresholds`, read at `now`: one build in the
 * floor's 30 s for every caller, through a part of the call's `runtime` where it names one, else
 * through one runtime of its own.
 */
export async function buildClusterHealthData(
  engine: ResolvedContractEngine,
  thresholds: VerdictThresholds,
  read: HealthRead = {},
): Promise<EngineHealthData> {
  const built = await healthFloor(engine, { thresholds }, () => build(engine, thresholds, read))
  return built.health
}
