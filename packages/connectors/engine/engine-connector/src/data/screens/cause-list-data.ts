/**
 * An engine's open root incidents by process and cause (#671, slice S5; D10's point 11 of the ADR
 * ui-foundation.md), over the engine a call resolved, in any dialect: the incident screen's feed
 * and `engine_get_screen`'s kind `causes`. The screens' builder (`CauseList` of
 * @miragon/pulse-screens/builder, #889) groups and bounds them, serialized by `ScreenJson`; this
 * module hands it the reads, each on its floor, and builds the answer per call, as old as the
 * older of its reads:
 *
 * - the processes with their counts are the engine screen's (`readEngineProcesses`), the very
 *   numbers the start page and the engine screen show, on their floor;
 * - the newest open root incidents the filter finds, newest first, as deep as I1 (b) sets: a
 *   cluster's 1,000 in pages of 100, its floored scan by the whole filter (`scanClusterFiltered`,
 *   which the verdict, the status and the cockpit's cause view share where the filter names no more
 *   than they do), those of a version the cluster no longer answers among them, each under its own
 *   process with its version unknown (`scannedIncidents`, owner decision 25 of #841), so the list
 *   counts what the status beside it counts; a Camunda 7 engine's 2,000 in pages of 500 on a floor
 *   of its own (`cause-walks.ts`), both by c8-core's walk of the contract's incident search;
 * - where the filter names a whole cause (its element, type and signature), the count at its
 *   element and type, an enrichment (`null` where it failed, never 0): the walk's own where it
 *   ended before its limit, since it read every incident the count counts, else the contract's
 *   `countIncidents`, kept 30 s per caller on Camunda 7 and for every caller on a cluster
 *   (`screen-floor.ts`), gone after a write tool answered on the engine (`dropOnWrite`).
 *
 * A later page of a cause's incidents (`after`) reads its walk alone, never the processes or the
 * count: on Camunda 7 the walk of its first page while the floor keeps it and it read every
 * incident of its filter or holds the whole page (`CauseList.PAGE_SIZE` rows after the cursor),
 * else a walk raised before the cursor, so a page is as long from the floor as from the engine.
 * The page's search (`q`) narrows the causes and the rows, never a count, and pushes nothing down,
 * so it shares its walk with the list it narrows.
 *
 * Camunda 7 puts a multi-instance body's incidents on its element (the contract's rule, c7-core's
 * `multi-instance-body.ts`), so an element named by its body's id (`X#multiInstanceBody`) reads as
 * `X` (`elementOfActivity`), and neither a page nor the model knows the suffix. Its incidents
 * outside any process (a batch's or the history cleanup's failed job) the contract passes over, so
 * an answer that names no process and no element says so (`unread: ["outsideAnyProcess"]`), never
 * summed into a process; a cluster raises none. A cluster that lists no process to the server and
 * whose walk holds no incident (none deployed, or a client without read rights, which gets empty
 * lists, not an error) says nothing it could count: its answer holds no list and no cause and
 * names why (`unread: ["noProcessListed"]`), never a 0, as its verdict judges none. For the
 * model's kind a type the engine's dialect cannot hold is refused before anything is read
 * (`refuseForeignId`), one a later cluster version names before the scan, on a miss of its floor
 * alone (`refuseIncidentTypeOfLaterVersion`): its caller named another engine's word. The page's
 * feed asks every engine for the type one of them named (a Camunda 7 cause across engines, the
 * type picked in its filter), so there such a type holds no incident, exactly: an empty and
 * complete list, read of nothing but the cluster's version where only a later one names it
 * (`foreignType: "none"`). A cursor that is none of a cause's incidents or that names no cause is
 * refused for both.
 */

import { elementOfActivity, engineDateMillis, toEngineDate } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  ElementId,
  type IncidentCount,
  type IncidentFilter,
  IsoTimestamp,
  type ProcessRuntime,
  TenantId,
} from "@miragon/pulse-engine-core"
import type { CauseListData, CauseUnreadCode } from "@miragon/pulse-screens"
import {
  CauseList,
  type CauseFilter,
  type CauseListModel,
  type CauseListRequest,
  type IncidentScan,
  ScreenJson,
} from "@miragon/pulse-screens/builder"
import { WorkflowToolError } from "../../lib/core-adapter/workflow-errors.js"
import { CLUSTER_SCAN_LIMIT, scannedIncidents } from "../../lib/engine/cluster-judgement.js"
import {
  dialectArgumentsOf,
  refuseForeignId,
  refuseIncidentTypeOfLaterVersion,
} from "../../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { incidentFilterKey, scanClusterFiltered } from "../cluster-incident-scan.js"
import { CAMUNDA_7_WALK, keptWalkFor, type TimedWalk, walkCamunda7 } from "./cause-walks.js"
import { readEngineProcesses } from "./engine-screen-data.js"
import { screenFloor } from "./screen-floor.js"

/**
 * What the feed takes: a process by its key and its tenant, an element, the engine's type word, a
 * message's signature, a time they were raised before, the cursor of a cause's later page and the
 * page's search; the model's kind takes the same but the search, in its own names.
 */
export interface CauseListRequestData {
  readonly process?: string | undefined
  readonly tenantId?: string | undefined
  readonly activityId?: string | undefined
  readonly incidentType?: string | undefined
  readonly messageSignature?: string | undefined
  readonly incidentTimestampBefore?: string | undefined
  readonly after?: string | undefined
  readonly q?: string | undefined
}

/**
 * What a call makes of an incident type its engine cannot hold (another dialect's word, or one only
 * a later cluster version names): the model's kind refuses it (`refuse`), the page's feed answers
 * that the engine holds no incident of it (`none`).
 */
type ForeignType = "refuse" | "none"

/** How a cause list is asked: the clock it is read by, and what a foreign type gets. */
export interface CauseListCall {
  readonly now?: () => Date
  readonly foreignType?: ForeignType
}

/** The count at a cause's element and type, kept as the screens' reads are. */
const countFloor = screenFloor<IncidentCount>({ dropOnWrite: true })

/** A walk that read no incident and ended before its limit. */
const NO_INCIDENTS: IncidentScan = { items: [], truncated: false }

/** The older of two times. */
const older = (left: Date, right: Date): Date => (left <= right ? left : right)

/** The instant `input` names, ISO 8601 as the schema took it. */
function instantOf(input: string): IsoTimestamp {
  const millis = engineDateMillis(toEngineDate(input))
  if (millis === null) throw new RangeError(`"${input}" names no instant`)
  return IsoTimestamp(new Date(millis).toISOString())
}

/** `fields` without those it does not give. */
function present<T extends object>(fields: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>
}

/** The builder's filter of `request` on `engine`: a Camunda 7 body's element as its element. */
function filterOf(engine: RuntimeEngine, request: CauseListRequestData): CauseFilter {
  const { process, tenantId, activityId, incidentTimestampBefore: before } = request
  const element =
    "client" in engine && activityId !== undefined ? elementOfActivity(activityId) : activityId
  return present({
    bpmnProcessId: process === undefined ? undefined : BpmnProcessId(process),
    tenantId: tenantId === undefined ? undefined : TenantId(tenantId),
    elementId: element === undefined ? undefined : ElementId(element),
    type: request.incidentType,
    signature: request.messageSignature,
    before: before === undefined ? undefined : instantOf(before),
    search: request.q,
  })
}

/** The refusal of a cursor `engine` cannot page by, with why. */
function cursorRefusal(engine: RuntimeEngine, after: string, why: string): WorkflowToolError {
  return new WorkflowToolError(
    "INVALID_SELECTION",
    `after "${after}" is no cursor of engine "${engine.engineId}": ${why}`,
  )
}

/**
 * The refusal of `after` where `filter` names no cause (its element, type and signature) or it is
 * none of a cause's cursors, before anything is read.
 */
function checkCursor(engine: RuntimeEngine, filter: CauseFilter, after: string): void {
  const { elementId, type, signature } = filter
  if (elementId === undefined || type === undefined || signature === undefined) {
    throw cursorRefusal(
      engine,
      after,
      "it pages one cause's incidents, so it takes activityId, incidentType and messageSignature.",
    )
  }
  const at = after.indexOf("|")
  if (at === -1 || Number.isNaN(Date.parse(after.slice(0, at)))) {
    throw cursorRefusal(engine, after, "it takes the next of the page before, as given.")
  }
}

/**
 * What the builder is asked: `engine`'s depth, the filter, the cursor and, on Camunda 7 where the
 * filter names no process and no element, the incidents outside any process it does not read.
 */
function causeRequestOf(
  engine: RuntimeEngine,
  filter: CauseFilter,
  after?: string,
): CauseListRequest {
  const camunda7 = "client" in engine
  const unread: CauseUnreadCode[] =
    camunda7 && filter.bpmnProcessId === undefined && filter.elementId === undefined
      ? ["outsideAnyProcess"]
      : []
  return {
    limit: camunda7 ? CAMUNDA_7_WALK.limit : CLUSTER_SCAN_LIMIT,
    filter,
    ...(after === undefined ? {} : { after }),
    ...(unread.length === 0 ? {} : { unread }),
  }
}

/** How the reads of one call are made: its runtime, its clock and what a foreign type gets. */
interface CallReads {
  readonly engine: RuntimeEngine
  readonly runtime: ProcessRuntime
  readonly now: () => Date
  readonly foreignType: ForeignType
}

/** The refusal of a type the cluster's version does not name, the one refusal a scan throws. */
const isRefusal = (error: unknown): boolean =>
  error instanceof WorkflowToolError && error.code === "INVALID_SELECTION"

/**
 * The newest open root incidents of `filter` on the call's engine, on its dialect's floor; a
 * cluster's those of a version it no longer answers among them. A type the cluster's version does
 * not name is refused before the scan (the one refusal the scan throws), or, for the page's feed,
 * holds no incident there: a walk of none, which the floor does not keep.
 */
async function walkOf(
  { engine, runtime, now, foreignType }: CallReads,
  filter: IncidentFilter,
): Promise<TimedWalk> {
  if ("client" in engine) return walkCamunda7(engine, filter, { runtime, now })
  const before = (walked: Pick<ProcessRuntime, "describeEngine">) =>
    refuseIncidentTypeOfLaterVersion(engine, walked, filter.type)
  try {
    const { scan, asOf } = await scanClusterFiltered(engine, filter, { runtime, now, before })
    return { scan: { items: scannedIncidents(scan), truncated: scan.truncated }, asOf }
  } catch (error) {
    if (foreignType === "none" && isRefusal(error)) {
      return { scan: NO_INCIDENTS, asOf: now() }
    }
    throw error
  }
}

/**
 * The later page `request` asks for: on Camunda 7 from the walk of its first page where the floor
 * keeps it and it read every incident of its filter or holds the whole page, else from a walk
 * raised before the cursor.
 */
async function laterPageOf(reads: CallReads, request: CauseListRequest): Promise<CauseListModel> {
  const { engine } = reads
  const pageOf = ({ scan, asOf }: TimedWalk) =>
    CauseList.later({ engine: engine.engineId, asOf, request, scan })
  if ("client" in engine) {
    const kept = keptWalkFor(engine, CauseList.scanFilter({ ...request, after: undefined }))
    const page = kept === undefined ? undefined : pageOf(kept)
    const rows = page?.cause?.rows.length ?? 0
    if (page !== undefined && (kept?.scan.truncated === false || rows >= CauseList.PAGE_SIZE)) {
      return page
    }
  }
  return pageOf(await walkOf(reads, CauseList.scanFilter(request)))
}

/**
 * Whether `engine`'s answer says nothing it could count: a cluster that lists no process to the
 * server and whose walk holds no incident, a client without read rights or none deployed alike.
 */
const listsNothing = (
  engine: RuntimeEngine,
  definitions: readonly unknown[],
  scan: IncidentScan,
): boolean => !("client" in engine) && definitions.length === 0 && scan.items.length === 0

/**
 * The count at a cause's element and type by `filter`: the walk's own where it ended before its
 * limit, every incident it read once; else the engine's, on its floor; `null` where that failed.
 */
function countAtElement(
  { engine, runtime }: CallReads,
  filter: IncidentFilter,
  scan: IncidentScan,
): Promise<IncidentCount | null> {
  if (!scan.truncated) {
    return Promise.resolve({ count: new Set(scan.items.map(({ id }) => id)).size })
  }
  return countFloor(engine, incidentFilterKey(filter), () => runtime.countIncidents(filter)).catch(
    () => null,
  )
}

/**
 * The first page `request` asks for: its processes and its walk, and, where it names a whole cause,
 * the count at that cause's element; a cluster that lists nothing it could count says so.
 */
async function firstPageOf(reads: CallReads, request: CauseListRequest): Promise<CauseListModel> {
  const { engine, now } = reads
  const scanFilter = CauseList.scanFilter(request)
  const [processes, walk] = await Promise.all([
    readEngineProcesses(engine, { now, runtime: reads.runtime }),
    walkOf(reads, scanFilter),
  ])
  const unknown = listsNothing(engine, processes.definitions, walk.scan)
  const answered: CauseListRequest = unknown ? { ...request, unread: ["noProcessListed"] } : request
  const atElement =
    CauseList.countsAtElement(answered) && !unknown
      ? await countAtElement(reads, scanFilter, walk.scan)
      : undefined
  return CauseList.of({
    engine: engine.engineId,
    asOf: older(processes.asOf, walk.asOf),
    request: answered,
    scan: walk.scan,
    definitions: processes.definitions,
    atElement,
  })
}

/**
 * The answer of a type `engine`'s dialect cannot hold, as the page's feed asks it, read of nothing:
 * no incident of it, exactly, so no process, no cause and a count of 0 at a cause's element.
 */
function noneOf(engine: RuntimeEngine, request: CauseListRequest, asOf: Date): CauseListModel {
  const facts = { engine: engine.engineId, asOf, request, scan: NO_INCIDENTS }
  if (request.after !== undefined) return CauseList.later(facts)
  const atElement = CauseList.countsAtElement(request) ? { count: 0 } : undefined
  return CauseList.of({ ...facts, definitions: [], atElement })
}

/** Whether `engine`'s dialect can hold the incident type `type`; no type, no question. */
const holdsType = (engine: RuntimeEngine, type: string | undefined): boolean =>
  type === undefined || dialectArgumentsOf(engine).incidentType(type)

/**
 * The cause list of `request` on `engine`, read at `now`: its processes, its walk and, where it
 * names a whole cause, the count at that cause's element, each on its floor; a later page its walk
 * alone. A type the engine cannot hold is refused, or for the page's feed (`foreignType: "none"`)
 * holds no incident there.
 */
export async function buildCauseListData(
  engine: RuntimeEngine,
  request: CauseListRequestData,
  { now = () => new Date(), foreignType = "refuse" }: CauseListCall = {},
): Promise<CauseListData> {
  if (foreignType === "refuse") refuseForeignId(engine, "incident type", request.incidentType)
  const filter = filterOf(engine, request)
  if (request.after !== undefined) checkCursor(engine, filter, request.after)
  const asked = causeRequestOf(engine, filter, request.after)
  if (!holdsType(engine, filter.type)) return ScreenJson.causeList(noneOf(engine, asked, now()))
  // One runtime for the call's reads: the processes, the walk and the count.
  const reads: CallReads = { engine, runtime: runtimeOf(engine), now, foreignType }
  const model =
    request.after === undefined ? await firstPageOf(reads, asked) : await laterPageOf(reads, asked)
  return ScreenJson.causeList(model)
}
