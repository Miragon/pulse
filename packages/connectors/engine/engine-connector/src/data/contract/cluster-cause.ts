/**
 * The cockpit's cause view of a Camunda 8 cluster (#767, slice C7; owner decision Q4 a): one cause's
 * open incidents in the view model of Camunda 7's (cluster-detail-data.ts), whose builder stays as
 * it was. A cause is what the overview's causes group by (`IncidentCauses`, B5): the element it was
 * raised at, the engine's type word (`JOB_NO_RETRIES`) and, where the view names one, the mask of
 * its message (`messageSignature`). A cluster copies no incident, so every incident is a root
 * incident and none counts at a call activity above it (D2).
 *
 * - Its rows are the cluster's scan of the element's incidents of the type (`scanClusterCause`, C6's
 *   filters), newest first, the newest 1,000 at most, on the floor of 30 s per engine every caller
 *   shares (owner decision Q9); those of the message signature where it names one. An incident of
 *   a version the cluster no longer answers is a row as any other (owner decision 25 of #841, as
 *   the overview's causes count it), its process by its id where no version names it.
 * - Its count is the scan's where the scan holds the whole cause, else the contract's count of the
 *   element's incidents of the type (`countIncidents`), a lower bound where the cluster stopped
 *   counting (`incidentCountAtLeast`); a count no greater than the cut scan's rows lags behind it
 *   (read after it), so it is their lower bound, the rows and one more (`pastRows`). Its last hour
 *   is the scan's where it reaches past the hour, else counted alike, a lower bound where the
 *   cluster stopped. No engine counts by a message signature (Pulse's mask of a message, which no
 *   message filter of an engine reproduces), so with a signature a count the scan cannot vouch for
 *   is null, as Camunda 7's builder leaves it.
 * - Its process is the one its scanned incidents lie in, a key in one tenant, else none; its names
 *   (the element's, a row's process) come from the diagrams of the versions the rows name, and a
 *   row's instance shows by its business key, each an enrichment.
 * - Its search finds a row by a part of its instance's or incident's id (`idMatcher`): the contract
 *   finds an instance by its whole business key alone, so a cluster's list is searched by ids, which
 *   its search box says. It narrows the list alone, never the counts.
 */

import {
  ElementId,
  type IncidentCount,
  IncidentCauses,
  InstanceId,
  IsoTimestamp,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { type ScannedIncident, scannedIncidents } from "../../lib/engine/cluster-judgement.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import {
  LIST_PAGE_SIZE,
  type ClusterDetailData,
  type ClusterIncidentRow,
  type ClusterProcess,
} from "../../view-models.js"
import type { ClusterDetailArgs } from "../cluster-detail-data.js"
import { type ClusterIncidentScan, scanClusterCause } from "../cluster-incident-scan.js"
import { truncateMessage } from "../../lib/mcp/failure-text.js"
import { HOUR_MS } from "../cluster-scan.js"
import {
  elementNameIn,
  type NamesByDefinition,
  namesOfVersions,
  processNameIn,
} from "../definition-info.js"
import { ProcessTally } from "../health-processes.js"
import { idMatcher } from "../id-search.js"
import { screenFloor } from "../screens/screen-floor.js"
import { pastRows } from "./cluster-activities.js"
import { processOfVersion } from "./cluster-causes.js"
import { enrichment, type Missed } from "./enrichment.js"

/**
 * What the view reads of a cause, kept 30 s per engine from when its scan began (`readAt`) until a
 * write on the cluster (`dropOnWrite`): its scan and the counts past it.
 */
interface CauseRead {
  readonly scan: ClusterIncidentScan
  /** The element's incidents of the type, counted where the scan does not hold them all. */
  readonly total: IncidentCount | null
  /** Those of the last hour, counted where the scan does not reach past the hour. */
  readonly lastHour: IncidentCount | null
  /** When the scan began, or the read where that is older (ISO): the view's "As of". */
  readonly readAt: string
}

const causeFloor = screenFloor<CauseRead>({
  readAt: ({ readAt }) => Date.parse(readAt),
  dropOnWrite: true,
})

/** Whether `scan` holds every incident raised since `sinceMs`: whole, or its oldest older. */
function reaches(scan: ClusterIncidentScan, sinceMs: number): boolean {
  const oldest = scannedIncidents(scan).at(-1)
  return !scan.truncated || (oldest !== undefined && Date.parse(oldest.createdAt) < sinceMs)
}

/**
 * The cause's scan and the counts past it on `runtime`, read at `nowMs`: as old as its scan, which
 * may be kept from before, its last hour the one before that.
 */
async function readCause(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  { activityId, incidentType }: ClusterDetailArgs,
  nowMs: number,
): Promise<CauseRead> {
  const { scan, asOf } = await scanClusterCause(
    engine,
    { elementId: activityId, type: incidentType },
    runtime,
  )
  const filter = { elementId: ElementId(activityId), type: incidentType }
  const readAtMs = Math.min(nowMs, asOf.getTime())
  const sinceMs = readAtMs - HOUR_MS
  const createdAfter = IsoTimestamp(new Date(sinceMs).toISOString())
  const [total, lastHour] = await Promise.all([
    scan.truncated ? runtime.countIncidents(filter) : Promise.resolve(null),
    reaches(scan, sinceMs)
      ? Promise.resolve(null)
      : runtime.countIncidents({ ...filter, createdAfter }),
  ])
  return { scan, total, lastHour, readAt: new Date(readAtMs).toISOString() }
}

/** A count as the view model takes it, its lower bound flagged under `flag`. */
function countedAs<K extends string>(
  count: IncidentCount,
  flag: K,
): { readonly value: number; readonly flags: Partial<Record<K, true>> } {
  return {
    value: count.count,
    flags: count.atLeast === true ? ({ [flag]: true } as Record<K, true>) : {},
  }
}

/** The cause's members: its scan's incidents, those of the message signature where one is named. */
interface Members {
  readonly read: CauseRead
  readonly matching: readonly ScannedIncident[]
  /** The view filters by a message signature, which no engine counts by. */
  readonly bySignature: boolean
}

/**
 * The cause's count: the scan's where it holds the whole cause, else the contract's count without
 * a signature, past the cut scan's rows (`pastRows`: a lower bound where so flagged, and where the
 * count, read after the scan, lags behind it); null with one.
 */
function totalOf({ read, matching, bySignature }: Members) {
  if (!read.scan.truncated) return { incidentCount: matching.length }
  if (read.total === null || bySignature) return { incidentCount: null }
  const total = pastRows(scannedIncidents(read.scan).length, read.total)
  const { value, flags } = countedAs(total, "incidentCountAtLeast")
  return { incidentCount: value, ...flags }
}

/** The cause's last hour, alike: the scan's where it reaches past the hour, else counted. */
function lastHourOf({ read, matching, bySignature }: Members) {
  const sinceMs = Date.parse(read.readAt) - HOUR_MS
  if (reaches(read.scan, sinceMs)) {
    return {
      lastHourCount: matching.filter(({ createdAt }) => Date.parse(createdAt) >= sinceMs).length,
    }
  }
  if (read.lastHour === null || bySignature) return { lastHourCount: null }
  const { value, flags } = countedAs(read.lastHour, "lastHourCountAtLeast")
  return { lastHourCount: value, ...flags }
}

/** The processes `incidents` lie in, each a key in one tenant, the most affected first. */
function tallyOf(incidents: readonly ScannedIncident[]): ProcessTally {
  const tally = new ProcessTally()
  for (const incident of incidents) tally.add(processOfVersion(incident.definition))
  return tally
}

/** The one process of `processes`; null for none or several. */
function oneOf(processes: readonly ClusterProcess[]): ClusterProcess | null {
  return processes.length === 1 ? (processes[0] ?? null) : null
}

/** The rows of the search: those whose instance's or own id holds the term; every row without. */
function searched(
  matching: readonly ScannedIncident[],
  term: string | undefined,
): readonly ScannedIncident[] {
  if (!term) return matching
  const inId = idMatcher(term)
  return matching.filter(({ id, instanceId }) => inId(instanceId) || inId(id))
}

/** The business key of each instance `ids` names, where the cluster gives one (enrichment). */
async function businessKeysOf(
  runtime: ProcessRuntime,
  ids: readonly string[],
  missed: Missed,
): Promise<ReadonlyMap<string, string>> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map()
  const page = await enrichment(
    runtime.searchInstances({ instanceIds: unique.map(InstanceId) }, { limit: unique.length }),
    missed,
  )
  return new Map(
    (page?.items ?? []).flatMap(({ id, businessKey }) =>
      businessKey === undefined ? [] : [[id, businessKey] as const],
    ),
  )
}

/** A row of the cause's list: its instance by its business key, its process by its name. */
function rowOf(
  incident: ScannedIncident,
  names: NamesByDefinition,
  keys: ReadonlyMap<string, string>,
): ClusterIncidentRow {
  const { definition } = incident
  return {
    incidentId: incident.id,
    processInstanceId: incident.instanceId,
    businessKey: keys.get(incident.instanceId) ?? null,
    processDefinitionKey: definition.bpmnProcessId,
    processDefinitionName:
      processNameIn(names, definition.id, definition.bpmnProcessId) ?? definition.name ?? null,
    incidentTimestamp: incident.createdAt,
  }
}

/** The page of `listed` the paging asks for, as Camunda 7's view pages its scan. */
function pageOf(
  listed: readonly ScannedIncident[],
  args: ClusterDetailArgs,
): readonly ScannedIncident[] {
  const first = Math.max(0, args.firstResult ?? 0)
  return listed.slice(first, first + (args.maxResults ?? LIST_PAGE_SIZE))
}

/** The cause's members of `read`: those of the message signature `signature`; every one without. */
function membersOf(read: CauseRead, signature: string | undefined): Members {
  const matching = scannedIncidents(read.scan).filter(
    ({ message }) => signature === undefined || IncidentCauses.signature(message) === signature,
  )
  return { read, matching, bySignature: signature !== undefined }
}

/** What the cause's members say of it: when it began and lies, its processes, its message. */
function factsOf({ read, matching }: Members) {
  const [newest] = matching
  const tally = tallyOf(matching)
  return {
    scannedIncidentCount: matching.length,
    // Its oldest row is the cause's first only where the scan holds the whole cause.
    firstSeen: read.scan.truncated ? null : (matching.at(-1)?.createdAt ?? null),
    latestIncident: newest?.createdAt ?? null,
    processDefinitionKeys: tally.keys(),
    process: oneOf(tally.processes()),
    representativeMessage: truncateMessage(newest?.message ?? null, 600),
  }
}

/** The names of the newest member's and the page's versions, and the page's business keys. */
async function enrichmentsOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  newest: ScannedIncident | undefined,
  page: readonly ScannedIncident[],
) {
  const missed: Missed = { part: false }
  const versions = [newest?.definition.id, ...page.map(({ definition }) => definition.id)]
  const [names, keys] = await Promise.all([
    namesOfVersions(engine, runtime, versions, missed),
    businessKeysOf(
      runtime,
      page.map(({ instanceId }) => instanceId),
      missed,
    ),
  ])
  return { names, keys }
}

/** The cockpit's cause view of `args` on the cluster `engine`, read at `now`. */
export async function buildClusterCauseData(
  engine: ResolvedContractEngine,
  args: ClusterDetailArgs,
  now: () => number = () => Date.now(),
): Promise<ClusterDetailData> {
  const runtime = runtimeOf(engine)
  const nowMs = now()
  // Primary: the scan and its counts fail the call, never a view of zeros.
  const read = await causeFloor(
    engine,
    { activityId: args.activityId, type: args.incidentType },
    () => readCause(engine, runtime, args, nowMs),
  )
  const members = membersOf(read, args.messageSignature)
  const listed = searched(members.matching, args.businessKeyLike)
  const page = pageOf(listed, args)
  const [newest] = members.matching
  const { names, keys } = await enrichmentsOf(engine, runtime, newest, page)
  return {
    activityId: args.activityId,
    activityName: elementNameIn(names, newest?.definition.id, args.activityId),
    incidentType: args.incidentType,
    messageSignature: args.messageSignature ?? null,
    ...totalOf(members),
    ...lastHourOf(members),
    ...factsOf(members),
    incidents: page.map((incident) => rowOf(incident, names, keys)),
    totalMatching: listed.length,
    fetchedAt: read.readAt,
    engineId: engine.engineId,
  }
}
