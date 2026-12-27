/**
 * The cockpit's incidents of a Camunda 8 cluster (#767, slice C2; owner decision Q4 a): the shared
 * screens' incident list (`IncidentList` of @miragon/pulse-screens/builder, A4) mapped into the
 * cockpit's view model. Its cards and their sum are the list's processes and totals over the
 * engine screen's list of processes (`readEngineProcesses`, on its floor), the numbers of the web
 * app's and the model's incident list (D2) wherever the scan beside them agrees: a card per
 * process, a key in one tenant, with open incidents (a cluster copies none), the most first, at
 * least that many where the cluster stopped counting. Its rows are the newest open incidents of the
 * cluster's one scan (`scanClusterFiltered`, which the overview's causes read too), which give
 * each card's breakdown per element and incident type, as Camunda 7's scan gives it: complete only
 * where the card's count is exact and the scan holds as many, so a card never counts its activities
 * from a part. As the overview's health counts (c8-core's judgement, through `countingScanned` of
 * lib/engine/cluster-judgement.ts), a process counts at least the incidents the scan holds of it,
 * and a process the list lacks (its list lags behind the scan) is a card of its own, at least its
 * scanned incidents, its running instances unknown, so the cards never count below the overview
 * over the same floored reads. The scan's incidents of a version the cluster no longer answers
 * count, card and break down as any other (owner decision 25 of #841, `scannedIncidents`), as the
 * overview's judgement counts them; where a process the list lacks holds only such incidents, its
 * card's latest version is unknown (null). An element is named by its newest
 * incident's version (`namesOfVersions`, enrichment). With a process key the cards are that key's
 * in every tenant, as Camunda 7's, its breakdown from a scan of that key's incidents alone; an
 * incident type it refuses, since a cluster counts no incident by type. Where the cluster lists no
 * process to the server (none deployed, or a client without read rights, which gets empty lists,
 * not an error) and its scan holds no incident, the empty lists say nothing: the dashboard counts
 * none (`UNJUDGED`, null), as the overview and `engine_status` judge none, and calls no key not
 * deployed; where the scan holds incidents, their cards say at least those.
 */

import {
  BpmnProcessId,
  type DefinitionRef,
  type DefinitionSummary,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { IncidentList } from "@miragon/pulse-screens/builder"
import type { IncidentsDashboardFilters } from "../../feed-contracts.js"
import {
  countingScanned,
  type ScannedIncident,
  scannedIncidents,
  unlistedIncidents,
} from "../../lib/engine/cluster-judgement.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type {
  IncidentsDashboardActivity,
  IncidentsDashboardData,
  IncidentsDashboardProcess,
} from "../../view-models.js"
import { scanClusterFiltered } from "../cluster-incident-scan.js"
import { truncateMessage } from "../../lib/mcp/failure-text.js"
import {
  elementNameIn,
  type NamesByDefinition,
  namesOfVersions,
  unknownKeyError,
} from "../definition-info.js"
import { processIdOf } from "../health-processes.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import { processOfVersion } from "./cluster-causes.js"

/** Scanned incidents of one group, the newest first. */
type Members = readonly [ScannedIncident, ...ScannedIncident[]]

/** A card: its process, its scanned incidents (newest first), their groups per element and type. */
interface Card {
  readonly process: DefinitionSummary
  readonly scanned: readonly ScannedIncident[]
  readonly groups: readonly Members[]
}

/** The cards of processes the list lacks: all of them, and those whose versions are all gone. */
interface Unlisted {
  readonly processes: ReadonlySet<DefinitionSummary>
  readonly versionless: ReadonlySet<DefinitionSummary>
}

/** `incidents` grouped by `idOf`, each group in their order. */
function groupBy(
  incidents: readonly ScannedIncident[],
  idOf: (incident: ScannedIncident) => string,
) {
  const groups = new Map<string, [ScannedIncident, ...ScannedIncident[]]>()
  for (const incident of incidents) {
    const id = idOf(incident)
    const known = groups.get(id)
    if (known === undefined) groups.set(id, [incident])
    else known.push(incident)
  }
  return groups
}

/** Whether a card's breakdown holds every open incident of its process. */
const fullyScanned = ({ process, scanned }: Card) =>
  process.incidentsAtLeast !== true && scanned.length >= process.incidents

/** A card's activity: its element and incident type, from the scan's incidents of it. */
function activityOf(
  rows: Members,
  names: NamesByDefinition,
  complete: boolean,
): IncidentsDashboardActivity {
  const [newest] = rows
  return {
    activityId: newest.elementId,
    incidentType: newest.type,
    activityName: elementNameIn(names, newest.definition.id, newest.elementId),
    scannedIncidentCount: rows.length,
    representativeMessage: truncateMessage(newest.message),
    latestIncident: newest.createdAt,
    firstSeen: complete ? (rows.at(-1) ?? newest).createdAt : null,
  }
}

/**
 * A card of the dashboard; its running instances unknown where its process is one of `unlisted`,
 * which the list of processes lacks, and its latest version too where the scan names none of it.
 */
function processOf(
  card: Card,
  names: NamesByDefinition,
  unlisted: Unlisted,
): IncidentsDashboardProcess {
  const { process, scanned, groups } = card
  const { latest } = process
  const complete = fullyScanned(card)
  return {
    processDefinitionKey: latest.bpmnProcessId,
    ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
    processDefinitionName: latest.name ?? null,
    latestVersion: unlisted.versionless.has(process) ? null : latest.version,
    runningInstances: unlisted.processes.has(process) ? null : process.running,
    incidentCount: process.incidents,
    ...(process.incidentsAtLeast === true ? { incidentCountAtLeast: true as const } : {}),
    scannedIncidentCount: scanned.length,
    affectedActivityCount: complete
      ? new Set(scanned.map(({ elementId }) => elementId)).size
      : null,
    latestIncident: scanned[0]?.createdAt ?? null,
    cockpitUrl: null,
    activities: groups.map((rows) => activityOf(rows, names, complete)),
  }
}

/** The cards of `processes`, each with the scanned incidents of `rows` it holds, and its groups. */
function cardsOf(
  processes: readonly DefinitionSummary[],
  rows: readonly ScannedIncident[],
): Card[] {
  const byProcess = groupBy(rows, ({ definition }) => processIdOf(processOfVersion(definition)))
  return processes.map((process) => {
    const scanned = byProcess.get(processIdOf(processOfVersion(process.latest))) ?? []
    const groups = [...groupBy(scanned, ({ elementId, type }) => `${elementId} ${type}`).values()]
    return { process, scanned, groups: groups.sort((a, b) => b.length - a.length) }
  })
}

/** The newest version `members` name that the cluster answers; none where every one is gone. */
function newestKnown(members: Members): DefinitionRef | undefined {
  let newest: DefinitionRef | undefined
  for (const { definition } of members) {
    const { version } = definition
    if (version !== undefined && (newest === undefined || version > newest.version)) {
      newest = { ...definition, version }
    }
  }
  return newest
}

/**
 * The processes `incidents` (the scan's, of processes the list lacks) lie in, each at least its
 * scanned incidents, under the newest version they name the cluster answers; one whose incidents
 * are all of versions gone stands under its newest incident's version key, its version unknown
 * (`versionless`, whose card says it null). Its running instances and those with an incident the
 * list would count serve its order among cards of as many incidents alone: its card says them
 * unknown (`processOf`).
 */
function unlistedProcesses(incidents: readonly ScannedIncident[]) {
  const byProcess = groupBy(incidents, ({ definition }) =>
    processIdOf(processOfVersion(definition)),
  )
  const versionless = new Set<DefinitionSummary>()
  const processes = [...byProcess.values()].map((members) => {
    const known = newestKnown(members)
    const process: DefinitionSummary = {
      latest: known ?? { ...members[0].definition, version: 0 },
      running: 0,
      withIncident: 0,
      incidents: members.length,
      incidentsAtLeast: true,
    }
    if (known === undefined) versionless.add(process)
    return process
  })
  return { processes, versionless }
}

/** The activities of every card summed, where every card's breakdown is complete; else unknown. */
function affectedActivities(processes: readonly IncidentsDashboardProcess[]): number | null {
  const counts = processes.map(({ affectedActivityCount }) => affectedActivityCount)
  return counts.every((count) => count !== null)
    ? counts.reduce<number>((sum, count) => sum + (count ?? 0), 0)
    : null
}

/** Refuses a filter a cluster cannot answer: an incident type, which it counts none by. */
function refuseIncidentType(engine: ResolvedContractEngine, incidentType: string | undefined) {
  if (incidentType === undefined) return
  throw new RuntimeError(
    "unsupported",
    `Engine "${engine.engineId}" is a Camunda 8 cluster, which counts no incident by type: ` +
      "its incidents are read without incidentType.",
  )
}

/** The counts and cards of a dashboard. */
type Counted = Omit<IncidentsDashboardData, "filters" | "fetchedAt" | "engineVendor" | "engineId">

/** The counts of a cluster whose empty lists say nothing: none, never a 0. */
const UNJUDGED: Counted = {
  totalCount: null,
  processCount: null,
  affectedActivityCount: null,
  latestIncident: null,
  processes: [],
}

/**
 * The counts and cards of `list` over the scan's `rows`, the `unlisted` processes' cards too, their
 * versions named through the call's runtime, the one a scan read now names them through.
 */
async function countedOf(
  { engine, runtime }: { engine: ResolvedContractEngine; runtime: ProcessRuntime },
  list: ReturnType<typeof IncidentList.of>,
  rows: readonly ScannedIncident[],
  unlisted: Unlisted,
): Promise<Counted> {
  const cards = cardsOf(list.processes ?? [], rows)
  const names = await namesOfVersions(
    engine,
    partOf(engine, runtime),
    cards.flatMap(({ groups }) => groups.map(([newest]) => newest.definition.id)),
    { part: false },
  )
  const processes = cards.map((card) => processOf(card, names, unlisted))
  const totals = list.totals ?? { processes: 0, incidents: 0, incidentsAtLeast: false }
  return {
    totalCount: totals.incidents,
    ...(totals.incidentsAtLeast ? { totalCountAtLeast: true as const } : {}),
    processCount: totals.processes,
    affectedActivityCount: affectedActivities(processes),
    latestIncident: rows[0]?.createdAt ?? null,
    processes,
  }
}

/** The incidents dashboard of the cluster `engine`, with `filters`, read at `now`. */
export async function buildClusterIncidentsData(
  engine: ResolvedContractEngine,
  filters: IncidentsDashboardFilters,
  now: () => Date = () => new Date(),
): Promise<IncidentsDashboardData> {
  const { processDefinitionKey: key, incidentType } = filters
  refuseIncidentType(engine, incidentType)
  // One runtime for the call's reads, so the versions the scan names are named once.
  const runtime = runtimeOf(engine)
  const scope = key === undefined ? {} : { bpmnProcessId: BpmnProcessId(key) }
  const [{ asOf, definitions }, { scan, asOf: scannedAt }] = await Promise.all([
    readEngineProcesses(engine, { now, runtime }),
    scanClusterFiltered(engine, scope, { now, runtime }),
  ])
  const frame = {
    filters: { processDefinitionKey: key, incidentType },
    // The older read's time: each may answer from its floor (30 s).
    fetchedAt: new Date(Math.min(asOf.getTime(), scannedAt.getTime())).toISOString(),
    engineVendor: engine.provider.branding.displayName,
    engineId: engine.engineId,
  }
  const ofKey = ({ definition }: ScannedIncident) =>
    key === undefined || definition.bpmnProcessId === key
  const rows = scannedIncidents(scan).filter(ofKey)
  if (definitions.length === 0 && rows.length === 0) return { ...UNJUDGED, ...frame }
  const listed = definitions.filter(
    ({ latest }) => key === undefined || latest.bpmnProcessId === key,
  )
  const { processes: unlisted, versionless } = unlistedProcesses(
    unlistedIncidents(definitions, rows),
  )
  if (key !== undefined && listed.length + unlisted.length === 0) throw unknownKeyError(key)
  const list = IncidentList.of({
    engine: engine.engineId,
    asOf,
    // The cards read the scan's rows themselves (`countedOf`), those of versions gone among them.
    page: { items: scan.items.filter(ofKey) },
    definitions: [...countingScanned(listed, rows), ...unlisted],
  })
  const counted = await countedOf({ engine, runtime }, list, rows, {
    processes: new Set(unlisted),
    versionless,
  })
  return { ...counted, ...frame }
}
