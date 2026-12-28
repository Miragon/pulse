/**
 * The cockpit's process of a Camunda 8 cluster (#767, slice C4; owner decision Q4 a): the web app's
 * process screen (`buildProcessScreenData`, the shared screens' `ProcessScreen` on its floor)
 * mapped into the cockpit's process view model, with the process's counts per element as
 * `engine_activity_counts` counts them (`buildContractActivityCounts`, B2's builder on its floor),
 * so the view gives the web app's and the model's numbers over the same reads (D2):
 *
 * - The process is a key in one tenant: the one the call names, else the one engine-core's
 *   `ProcessTenants` names. Its diagram is its latest version's, through the one XML cache, and
 *   its running instances are its versions' as the process screen counts each, summed.
 * - Its open root incidents are counted as the engine screen's list of processes counts them (what
 *   `engine_status`, `engine_process_stats` and `engine_get_screen` show), and at least as many as
 *   the cluster's scan of its key holds of it, then a lower bound (`countingScanned`), as the
 *   overview's and the incidents' rows that open it count it: never below them over the same
 *   floored reads. A process the list lacks yet (deployed since) counts the scan's incidents of
 *   it, exact where the scan holds every incident of its key. Those of a version the cluster no
 *   longer answers count among them, as the overview's judgement counts them (owner decision 25 of
 *   #841), while its activities, which its counts per element tell, take their facts from the
 *   incidents of the versions those counts read.
 * - Its counts per element are summed over the versions that run something; a container the
 *   cluster left undivided holds its incidents together, its own and its called instances' split
 *   null (B1), never a false split. Each element's jobs without retries are among them (#841 J6),
 *   the column the flow's values show as on Camunda 7, and its open user tasks (U3), a column
 *   Camunda 7's flow shows too since #941, each counted by the tool's rule. Its affected
 *   activities are counted from them as Camunda 7 counts its own: those of the latest diagram, and
 *   those over every version, so an activity only older versions have is named apart, never lost.
 * - Its incidents per activity (`activities`, slice C7) are told from those counts, an undivided
 *   container's own as its group's first page counts them (cluster-activities.ts), kept 30 s per
 *   engine for every caller as the screens' reads are (`containerFloor`); where they are read, its
 *   affected activities are those groups, those of the latest diagram among them.
 * - Its jobs without retries are counted by the overview's rule (job-counts.ts, #841 J5): one
 *   count of its open jobs without retries in its tenant, 0 without a read where its row, raised
 *   by the scan of its key (the overview raises its rows by the cluster's scan of its newest
 *   incidents), shows neither an instance with incident nor an open incident, a lower bound where
 *   the cluster stopped counting; the KPI drills to them in the jobs view. Its Throughput, which
 *   reads a history per element, the widget leaves out and says why.
 *
 * The versions and the list of processes are primary: a key no version of which is deployed, or a
 * tenant that holds none of it, is refused as on Camunda 7 (`unknownKeyError`,
 * `unknownProcessError`), never a view of zeros. The scan, the diagram, the counts per element and
 * the jobs without retries are enrichments, each null where its read failed, so the view keeps what
 * it read; the elements' jobs without retries and open user tasks are each one apart from their
 * other counts (each row's null where its count failed, where `engine_activity_counts` fails the
 * call), so a failed count of them leaves the diagram's badges, the other values and the incidents
 * per activity as read. The
 * counts per element are the process's alone: where its key is deployed in other tenants too and
 * the process has none, `engine_activity_counts` would fold every tenant, so they are null. Where
 * their own read found another latest version than the process screen (a version deployed between
 * the two reads, each on its floor), they name the version they were summed onto, which the view
 * says.
 *
 * Every part reads through a part of its own of ONE runtime a call (`partOf`) where its floor holds
 * no answer, so the cluster's version, the diagram, each version the incidents name and each count
 * are read once a call, as the process and instance screens read their diagram once; a part that
 * waited on another part's read that failed reads it once itself.
 */

import {
  BpmnProcessId,
  type DefinitionSummary,
  type Incident,
  type IncidentCount,
  type JobCount,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { DefinitionRefData } from "@miragon/pulse-screens"
import { bpmnProcessNameOf, readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { bpmnActivityIds } from "../../lib/bpmn/bpmn-parse.js"
import {
  countingScanned,
  type ScannedIncident,
  scannedIncidents,
} from "../../lib/engine/cluster-judgement.js"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import { type Reading, view } from "../../lib/engine/floor.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type {
  IncidentsByProcess,
  ProcessElementCounts,
  ProcessElementRow,
  ProcessIncidentsActivity,
  ProcessIncidentsData,
} from "../../view-models.js"
import type { ActivityCountsData, ActivityCountsRow } from "../activity-counts-data.js"
import { type ClusterIncidentScan, scanClusterFiltered } from "../cluster-incident-scan.js"
import { unknownProcessError } from "../cockpit-process.js"
import { unknownKeyError } from "../definition-info.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import { UnknownProcessError } from "../screens/listed-process.js"
import {
  buildProcessScreenData,
  type ProcessScreenFeedData,
} from "../screens/process-screen-data.js"
import { screenFloor } from "../screens/screen-floor.js"
import { buildContractActivityCounts } from "./activity-counts.js"
import { clusterActivitiesOf, type OwnCount, raisedCount } from "./cluster-activities.js"
import { enrichment, type Missed } from "./enrichment.js"
import { failedJobsOfProcess } from "./job-counts.js"

/**
 * An undivided container's own open incidents (`raisedCount`, a search and where it has more a
 * count), by its process, tenant and element: kept 30 s per engine for every caller (owner
 * decision Q9 of #767), so an open or a Refresh of the process within it reads none again, until a
 * write on the cluster (`dropOnWrite`).
 */
const containerFloor = screenFloor<IncidentCount>({ dropOnWrite: true })

/**
 * The engine of a call and its one runtime, which each part of the view reads through where its
 * floor holds no answer, so the cluster's version and each version the parts name (their diagram,
 * the versions their incidents fall in) are read once a call.
 */
interface Call {
  readonly engine: ResolvedContractEngine
  readonly runtime: ProcessRuntime
}

/** What the route names: a process's key, and its tenant where it names one. */
export interface ClusterProcessTarget {
  readonly processDefinitionKey: string
  readonly tenantId?: string | undefined
}

/** The process the screen read: its key in its tenant, null for none. */
interface Process {
  readonly key: string
  readonly tenantId: string | null
}

/** Whether a version or a process's latest version is of `process`. */
const isOf =
  (process: Process) =>
  (ref: { readonly bpmnProcessId: string; readonly tenantId: string | null }) =>
    ref.bpmnProcessId === process.key && ref.tenantId === process.tenantId

/**
 * The process screen of the target through the call's `runtime`; a key or tenant without a version
 * refused as Camunda 7 words it.
 */
async function screenOf(
  { engine, runtime }: Call,
  { processDefinitionKey: key, tenantId }: ClusterProcessTarget,
): Promise<ProcessScreenFeedData> {
  try {
    return await buildProcessScreenData(engine, { process: key, tenantId }, { runtime })
  } catch (error: unknown) {
    if (!(error instanceof UnknownProcessError)) throw error
    throw tenantId === undefined ? unknownKeyError(key) : unknownProcessError(key, tenantId)
  }
}

/** The open root incidents of the process, a lower bound where so flagged. */
interface OpenIncidents {
  readonly incidentCount: number
  readonly incidentCountAtLeast?: true
}

const counted = (incidents: number, atLeast: boolean): OpenIncidents =>
  atLeast ? { incidentCount: incidents, incidentCountAtLeast: true } : { incidentCount: incidents }

/**
 * The process's open root incidents: its row of the list counted with the scan (`judged`, at least
 * the incidents `scanned` holds of it); without a row (the list lags), the scanned ones, exact
 * where the scan holds every open incident of the key, else a lower bound (none read: `≥ 0`).
 */
function incidentsOf(
  judged: DefinitionSummary | undefined,
  scanned: readonly ScannedIncident[],
  scan: ClusterIncidentScan | null,
): OpenIncidents {
  if (judged === undefined) return counted(scanned.length, scan?.truncated !== false)
  return counted(judged.incidents, judged.incidentsAtLeast === true)
}

/** The engine's other processes with open incidents, the most first, as the list counts them. */
function siblingsOf(listed: readonly DefinitionSummary[], process: Process): IncidentsByProcess[] {
  return listed
    .filter(({ latest, incidents }) => !isOf(process)(latest) && incidents > 0)
    .sort((left, right) => right.incidents - left.incidents)
    .map(({ latest, incidents, incidentsAtLeast }) => ({
      processDefinitionKey: latest.bpmnProcessId,
      ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
      processDefinitionName: latest.name ?? null,
      incidentCount: incidents,
      ...(incidentsAtLeast === true ? { incidentCountAtLeast: true as const } : {}),
    }))
}

const rowOf = (row: ActivityCountsRow): ProcessElementRow => ({
  activityId: row.activityId,
  activityName: row.name,
  inDiagram: row.inDiagram,
  running: row.running,
  incidents: row.incidents,
  incidentsInCalledInstances: row.incidentsInCalledInstances,
  failedJobs: row.failedJobs,
  ...(row.failedJobsAtLeast === undefined ? {} : { failedJobsAtLeast: row.failedJobsAtLeast }),
  openTasks: row.openTasks,
  ...(row.openTasksAtLeast === undefined ? {} : { openTasksAtLeast: row.openTasksAtLeast }),
  ...(row.undivided === undefined ? {} : { undivided: row.undivided }),
  ...(row.ownIncidentsAtLeast === undefined
    ? {}
    : { ownIncidentsAtLeast: row.ownIncidentsAtLeast }),
})

const elementCountsOf = (counts: ActivityCountsData): ProcessElementCounts => ({
  definitionId: counts.definitionId,
  version: counts.version,
  versionsCounted: counts.versionsCounted,
  decorations: counts.decorations,
  activities: counts.activities.map(rowOf),
})

/**
 * The process's counts per element, `engine_activity_counts`' answer for its key in its tenant,
 * read through the call's runtime, their jobs without retries and open user tasks an enrichment
 * (each row's null where its count failed); none where they would not be its alone (a process of
 * none whose key other tenants deploy too, which the tool folds) or their read failed.
 */
function countsOf(
  { engine, runtime }: Call,
  process: Process,
  sharesKey: boolean,
  missed: Missed,
): Promise<ActivityCountsData | null> {
  if (process.tenantId === null && sharesKey) return Promise.resolve(null)
  const args = {
    processDefinitionKey: process.key,
    ...(process.tenantId === null ? {} : { tenantId: process.tenantId }),
  }
  return enrichment(
    buildContractActivityCounts(engine, args, { runtime, counts: "enrichment" }),
    missed,
  )
}

/**
 * Whether an element holds an open root incident of the process: one counted there, or an
 * undivided container's known to be its own; null where a container left undivided holds
 * incidents none of which is known to be its own (they may all be its called instances').
 */
function holdsRootIncident(row: ProcessElementRow): boolean | null {
  if (row.incidents === 0) return false
  if (row.undivided !== true) return true
  return (row.ownIncidentsAtLeast ?? 0) > 0 ? true : null
}

/** How many of `rows` hold an open root incident; null where one may or may not. */
function affectedOf(rows: readonly ProcessElementRow[]): number | null {
  const held = rows.map(holdsRootIncident)
  return held.includes(null) ? null : held.filter(Boolean).length
}

/**
 * The diagram's activities and those of them that hold an open root incident of the process, and
 * the activities that hold one over every version (as Camunda 7's `activities` lists them, those
 * only older versions have too): null where the diagram, or the counts, are unread, or where a
 * container left undivided may hold one.
 */
function activityScopeOf(
  xml: string | null,
  elements: ProcessElementCounts | null,
  activities: readonly ProcessIncidentsActivity[] | null,
) {
  const rows = elements?.activities
  const affected = (held: (activityId: string) => boolean) => {
    if (activities !== null) return activities.filter((a) => held(a.activityId)).length
    return rows === undefined ? null : affectedOf(rows.filter((row) => held(row.activityId)))
  }
  const affectedActivityCount = affected(() => true)
  if (xml === null) {
    return { totalActivityCount: null, affectedDiagramActivityCount: null, affectedActivityCount }
  }
  const ids = new Set(bpmnActivityIds(xml))
  return {
    totalActivityCount: ids.size,
    affectedDiagramActivityCount: affected((activityId) => ids.has(activityId)),
    affectedActivityCount,
  }
}

/** The oldest of instants (ISO), none left out. */
const oldestOf = (...instants: ReadonlyArray<string | undefined>) =>
  instants
    .filter((instant): instant is string => instant !== undefined)
    .reduce((older, instant) => (Date.parse(instant) < Date.parse(older) ? instant : older))

/** The jobs without retries as the view shows them: null where unread, a lower bound flagged. */
function failedJobsOf(
  counted: JobCount | null,
): Pick<ProcessIncidentsData, "failedJobs" | "failedJobsAtLeast"> {
  if (counted === null) return { failedJobs: null }
  return counted.atLeast === true
    ? { failedJobs: counted.count, failedJobsAtLeast: true }
    : { failedJobs: counted.count }
}

/** When a count was read where it was (ISO); none where it was not read. */
const readTimeOf = (counted: { readonly readAt?: number } | null) =>
  counted?.readAt === undefined ? undefined : new Date(counted.readAt).toISOString()

/** The reads the view model is built from: the process, its screen and its version shown first. */
interface Reads {
  readonly process: Process
  readonly sharesKey: boolean
  readonly screen: ProcessScreenFeedData
  readonly selected: DefinitionRefData
  readonly listed: { readonly asOf: Date; readonly definitions: readonly DefinitionSummary[] }
  readonly scan: ClusterIncidentScan | null
  /** When the scan began; none where it was not read. */
  readonly scannedAt: Date | undefined
  readonly xml: string | null
  readonly counts: ActivityCountsData | null
}

/** The process's reads in `call`: its screen, the list and the scan at once, then the rest. */
async function readsOf(call: Call, target: ClusterProcessTarget, missed: Missed): Promise<Reads> {
  const { engine, runtime } = call
  const key = target.processDefinitionKey
  const ofKey = { bpmnProcessId: BpmnProcessId(key) }
  const [screen, listed, timed] = await Promise.all([
    screenOf(call, target),
    readEngineProcesses(engine),
    enrichment(scanClusterFiltered(engine, ofKey), missed),
  ])
  const { selected } = screen
  // A screen that found the process shows a version of it.
  if (selected === null) throw unknownKeyError(key)
  const process: Process = { key, tenantId: screen.tenantId ?? null }
  const sharesKey = listed.definitions.some(
    ({ latest }) => latest.bpmnProcessId === key && latest.tenantId !== process.tenantId,
  )
  const [xml, counts] = await Promise.all([
    enrichment(diagramXmlOf(engine, selected.id, partOf(engine, runtime)), missed),
    countsOf(call, process, sharesKey, missed),
  ])
  const scan = timed?.scan ?? null
  return { process, sharesKey, screen, selected, listed, scan, scannedAt: timed?.asOf, xml, counts }
}

/** The process as the view names it: its key, its tenant and its key's sharing, its diagram. */
function identityOf({ process, sharesKey, selected, xml }: Reads) {
  return {
    processDefinitionKey: process.key,
    ...(process.tenantId === null ? {} : { tenantId: process.tenantId }),
    ...(sharesKey ? { sharesKey: true as const } : {}),
    // The engine's name, else the diagram's (a Modeler pool around an unnamed process).
    processDefinitionName:
      selected.name ?? bpmnProcessNameOf(readBpmnNames(xml ?? ""), process.key),
    diagramVersion: selected.version,
    diagramDefinitionId: xml === null ? null : selected.id,
  }
}

/**
 * The process's incidents per activity from its counts per element and the scan of its key
 * (cluster-activities.ts), an undivided container's own on its floor: null where they cannot be
 * told, an enrichment.
 */
function activitiesOf(
  { engine, runtime }: Call,
  { process, scan }: Reads,
  elements: ProcessElementCounts | null,
  scanned: readonly Incident[],
): Promise<ProcessIncidentsActivity[] | null> {
  const rows = elements?.activities ?? null
  const ownOf: OwnCount = (elementId) =>
    containerFloor(engine, { ...process, elementId }, () =>
      raisedCount(partOf(engine, runtime), process, elementId),
    )
  return enrichment(clusterActivitiesOf(ownOf, rows, { read: scan, scanned }), { part: false })
}

/**
 * The scan's incidents of `process`, newest first: every open one (`open`), those of versions the
 * cluster no longer answers among them, which the view counts as the overview's judgement does,
 * and those of the versions its counts per element read (`scanned`), its activities' facts.
 */
function scannedOf(scan: ClusterIncidentScan | null, process: Process) {
  const ofProcess = ({ definition }: ScannedIncident) => isOf(process)(definition)
  return {
    open: (scan === null ? [] : scannedIncidents(scan)).filter(ofProcess),
    scanned: (scan?.items ?? []).filter(ofProcess),
  }
}

/** The cockpit's process view of `target` on the cluster `engine`. */
async function processDataOf(
  call: Reading<ResolvedContractEngine>,
  target: ClusterProcessTarget,
): Promise<ProcessIncidentsData> {
  const { engine } = call
  const reads = await readsOf(call, target, { part: false })
  const { process, screen, listed, scan, scannedAt, xml, counts } = reads
  const elements = counts === null ? null : elementCountsOf(counts)
  const { open, scanned } = scannedOf(scan, process)
  const row = listed.definitions.find(({ latest }) => isOf(process)(latest))
  // Its row at least the incidents the scan of its key holds of it, as the overview raises its
  // rows by the cluster's scan.
  const [judged] = row === undefined ? [] : countingScanned([row], open)
  const [activities, failed] = await Promise.all([
    activitiesOf(call, reads, elements, scanned),
    enrichment(failedJobsOfProcess(call, process, judged), { part: false }),
  ])
  const incidents = incidentsOf(judged, open, scan)
  const none = incidents.incidentCount === 0 && incidents.incidentCountAtLeast === undefined
  return {
    ...identityOf(reads),
    cockpitUrl: null,
    runningInstances: screen.versions.reduce((sum, { running }) => sum + running, 0),
    ...incidents,
    ...failedJobsOf(failed),
    ...activityScopeOf(xml, elements, activities),
    latestIncident: open[0]?.createdAt ?? null,
    activities,
    elements,
    siblingsWithIncidents: none ? siblingsOf(listed.definitions, process) : null,
    // The oldest read's time: each part may answer from its floor (30 s).
    fetchedAt: oldestOf(
      screen.asOf,
      listed.asOf.toISOString(),
      scannedAt?.toISOString(),
      counts?.asOf,
      readTimeOf(failed),
    ),
    engineVendor: engine.provider.branding.displayName,
    engineId: engine.engineId,
  }
}

/** The cockpit's process view of a process on a cluster, read through one runtime. */
export const buildClusterProcessData = view(processDataOf)
