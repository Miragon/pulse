/**
 * An engine's open root incidents over the engine a call resolved, in any dialect (#767, slice A4):
 * a page of 50, newest first, of the whole engine, of one version or of a process across its
 * versions in its tenant (B7: the process its key names where no tenant is asked,
 * `listed-process.ts`), narrowed by an instance, an element, an incident type and a window of when
 * they were raised (#841, slice M5, in the names `engine_list_incidents` takes them by), after the
 * cursor of a later page, and beside the whole engine's unfiltered first page the processes that
 * hold them with their counts and their sum, by the screens' builder (`IncidentList` of
 * @miragon/pulse-screens/builder) over the engine contract's runtime of the engine (`runtimeOf`),
 * serialized by `ScreenJson`: the same JSON an editor's adapter builds from the same answers (D2).
 * Each filter is a field of the contract's `IncidentFilter` its laws prove on every dialect: the
 * instance `instanceId`, the element `elementId`, the type `type`, the window `createdAfter` and
 * `createdBefore`; a time is strictly after or before its bound, as Camunda 7's incident query
 * reads `incidentTimestampAfter` and `incidentTimestampBefore`, so the window opens a millisecond
 * after its after bound, the precision both dialects record a time with. A filtered page carries
 * its rows and its cursor, no processes and no sum (`null`), since a process's counts are no
 * filter's. An instance's id or a type the engine's dialect cannot hold is refused before anything
 * is read (`dialect-arguments.ts`): a Camunda 7 instance's id on a cluster, a type no version of a
 * cluster names; a type a later version names than the cluster runs (8.10's on 8.9) once the
 * cluster's version is read, before the process and the search, at no request more, since a cluster
 * reads its version first. Incidents are open root incidents (D2, `COUNT_TERMS`): Camunda 7's
 * search drops the copy a call activity holds of a called instance's incident (c7-core's
 * `isRootIncident`), a Camunda 8 cluster raises none; the counts are the engine's per process
 * (`listDefinitions`: Camunda 7's definition statistics with the root incidents, a cluster's
 * incident count per process, a lower bound where it stopped counting), never counted from the
 * rows. The rows and the processes are the list, so a failure of either is the read's. Both load
 * the engine's database, so each stands on a floor of 30 s per caller (`screen-floor.ts`): the
 * processes on the engine screen's own (`readEngineProcesses`), which a page reading both shares,
 * the first page of rows on this feed's per arguments, filters included; a later page is read each
 * time, since its cursor belongs to the first page read before it. Both floors go for every caller
 * after a write tool answered on the engine (`dropOnWrite`), so the model that resolved an incident
 * or set a job's retries reads the list anew, as it reads the health. The list is as old as the
 * older of its reads. No page of the web app reads it yet: the model's `engine_get_screen`
 * (`screen` `incidents`, `json-forms.ts`) does, on the same floors.
 */

import { engineDateMillis, toEngineDate } from "@miragon/pulse-c7-core"
import {
  DefinitionId,
  ElementId,
  type Incident,
  InstanceId,
  IsoTimestamp,
  type Page,
  PageCursor,
} from "@miragon/pulse-engine-core"
import type { IncidentListData } from "@miragon/pulse-screens"
import {
  IncidentList,
  type IncidentListFilter,
  type ProcessInTenant,
  ScreenJson,
} from "@miragon/pulse-screens/builder"
import {
  refuseForeignId,
  refuseIncidentTypeOfLaterVersion,
} from "../../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { readEngineProcesses } from "./engine-screen-data.js"
import { listedProcessOf } from "./listed-process.js"
import { screenFloor } from "./screen-floor.js"

/**
 * What the feed takes: the version (none for the whole engine), the filters in the names
 * `engine_list_incidents` takes them by and the cursor of a later page; the model's list takes in
 * the version's place a process by its key and its tenant.
 */
export interface IncidentListRequestData {
  readonly definitionId?: string | undefined
  readonly processInstanceId?: string | undefined
  readonly activityId?: string | undefined
  readonly incidentType?: string | undefined
  readonly incidentTimestampAfter?: string | undefined
  readonly incidentTimestampBefore?: string | undefined
  readonly after?: string | undefined
  readonly process?: string | undefined
  readonly tenantId?: string | undefined
}

/** A page of rows, when it was read and the process it lists, if any. */
interface ListedPage extends IncidentPage {
  readonly process?: ProcessInTenant
}

/** A page of rows and when it was read. */
interface IncidentPage {
  readonly asOf: Date
  readonly page: Page<Incident>
}

/** What a refusal of a Camunda 7 instance's id on a cluster adds: where an instance is found. */
const FIND_IT = "engine_get_screen with screen find finds an instance by its business key."

/** The first page's floor, which a write tool's answer on the engine drops, as the processes'. */
const pageFloor = screenFloor<ListedPage>({ dropOnWrite: true })

/** The older of two times. */
const older = (left: Date, right: Date | undefined): Date =>
  right === undefined || left <= right ? left : right

/** The instant `input` names, ISO 8601 as the schema took it, `later` milliseconds after it. */
function instantOf(input: string, later = 0): IsoTimestamp {
  const millis = engineDateMillis(toEngineDate(input))
  if (millis === null) throw new RangeError(`"${input}" names no instant`)
  return IsoTimestamp(new Date(millis + later).toISOString())
}

/**
 * The contract's filter of `request`'s filters, each where it is given: a time strictly after its
 * after bound and before its before bound.
 */
function filterOf(request: IncidentListRequestData): IncidentListFilter {
  const { processInstanceId, activityId, incidentType } = request
  const { incidentTimestampAfter: after, incidentTimestampBefore: before } = request
  return {
    ...(processInstanceId === undefined ? {} : { instanceId: InstanceId(processInstanceId) }),
    ...(activityId === undefined ? {} : { elementId: ElementId(activityId) }),
    ...(incidentType === undefined ? {} : { type: incidentType }),
    ...(after === undefined ? {} : { createdAfter: instantOf(after, 1) }),
    ...(before === undefined ? {} : { createdBefore: instantOf(before) }),
  }
}

/**
 * What the first page's floor keeps it by, in one order whatever order a caller names them in, so
 * the model's tool and a page's feed asking alike share one read.
 */
function floorKeyOf(request: IncidentListRequestData): IncidentListRequestData {
  const { definitionId, processInstanceId, activityId, incidentType } = request
  const { incidentTimestampAfter, incidentTimestampBefore, process, tenantId } = request
  return {
    definitionId,
    processInstanceId,
    activityId,
    incidentType,
    incidentTimestampAfter,
    incidentTimestampBefore,
    process,
    tenantId,
  }
}

/** Refuses an instance's id or a type `engine`'s dialect cannot hold, before anything is read. */
function refuseUnheld(engine: RuntimeEngine, request: IncidentListRequestData): void {
  refuseForeignId(engine, "instance", request.processInstanceId, FIND_IT)
  refuseForeignId(engine, "incident type", request.incidentType)
}

/**
 * The incident list of `request` on `engine`, read at `now`: its first page and the processes each
 * one read in their floors' 30 s, a later page read each time.
 */
export async function buildIncidentListData(
  engine: RuntimeEngine,
  request: IncidentListRequestData,
  now: () => Date = () => new Date(),
): Promise<IncidentListData> {
  refuseUnheld(engine, request)
  const definitionId =
    request.definitionId === undefined ? undefined : DefinitionId(request.definitionId)
  const after = request.after === undefined ? undefined : PageCursor(request.after)
  const filter = filterOf(request)
  // One runtime for the call's reads: the page, the process it names and the processes.
  const runtime = runtimeOf(engine)
  const readPage = async (): Promise<ListedPage> => {
    await refuseIncidentTypeOfLaterVersion(engine, runtime, request.incidentType)
    const { process: key, tenantId } = request
    const process =
      key === undefined
        ? undefined
        : await listedProcessOf(engine, runtime, { process: key, tenantId, after })
    const asOf = now()
    const page = await IncidentList.page(runtime, definitionId ?? process, after, filter)
    return process === undefined ? { asOf, page } : { asOf, page, process }
  }
  const [rows, processes] = await Promise.all([
    after === undefined ? pageFloor(engine, floorKeyOf(request), readPage) : readPage(),
    request.process === undefined && IncidentList.readsProcesses({ definitionId, filter, after })
      ? readEngineProcesses(engine, { now, runtime })
      : undefined,
  ])
  const model = IncidentList.of({
    engine: engine.engineId,
    asOf: older(rows.asOf, processes?.asOf),
    definitionId,
    process: rows.process,
    page: rows.page,
    definitions: processes?.definitions,
  })
  return ScreenJson.incidentList(model)
}
