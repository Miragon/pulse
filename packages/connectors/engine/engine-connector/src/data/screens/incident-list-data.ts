/**
 * An engine's open root incidents over the engine a call resolved, in any dialect (#767, slice A4),
 * `engine_get_screen`'s kind `incidents` (`screen-kinds.ts`): a page of 50, newest first, of the
 * whole engine, of one version or of a process across its versions in its tenant (B7: the process
 * its key names where no tenant is asked, `listed-process.ts`), narrowed by an instance, an
 * element, an incident type and a window of when they were raised (#841, slice M5, in the names
 * `engine_list_incidents` takes them by), after the cursor of a later page, and beside the whole
 * engine's unfiltered first page the processes that hold them with their counts and their sum, by
 * the screens' builder (`IncidentList` of @miragon/pulse-screens/builder) over the engine
 * contract's runtime its floor or view hands it, serialized by `ScreenJson`: the same JSON an
 * editor's adapter builds from the same answers (D2). Each filter is a field of the contract's
 * `IncidentFilter` its laws prove on every dialect: the instance `instanceId`, the element
 * `elementId`, the type `type`, the window `createdAfter` and `createdBefore`; a time is strictly
 * after or before its bound, as Camunda 7's incident query reads `incidentTimestampAfter` and
 * `incidentTimestampBefore`, so the window opens a millisecond after its after bound, the precision
 * both dialects record a time with. A filtered page carries its rows and its cursor, no processes
 * and no sum (`null`), since a process's counts are no filter's. A type a later version names than
 * the cluster runs (8.10's on 8.9) is refused once the cluster's version is read, before the
 * process and the search, at no request more, since a cluster reads its version first. Incidents
 * are open root incidents (D2, `COUNT_TERMS`): Camunda 7's search drops the copy a call activity
 * holds of a called instance's incident (c7-core's `isRootIncident`), a Camunda 8 cluster raises
 * none; the counts are the engine's per process (`listDefinitions`: Camunda 7's definition
 * statistics with the root incidents, a cluster's incident count per process, a lower bound where
 * it stopped counting), never counted from the rows. The rows and the processes are the list, so a
 * failure of either is the read's. Both load the engine's database, so each stands on a floor of 30
 * s per caller (`floor`): the processes on the engine screen's own (`readEngineProcesses`), which a
 * page reading both shares, the first page of rows on this list's per arguments, filters included;
 * a later page is read each time, since its cursor belongs to the first page read before it. Both
 * floors go for every caller after a write on the engine, so the model that resolved an incident or
 * set a job's retries reads the list anew, as it reads the health. The list is as old as the older
 * of its reads.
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
import { refuseIncidentTypeOfLaterVersion } from "../../lib/engine/dialect-arguments.js"
import { floor, type Reading, view } from "../../lib/engine/floor.js"
import { readEngineProcesses } from "./engine-screen-data.js"
import { listedProcessOf } from "./listed-process.js"

/**
 * What the list takes, in the tool's names: a version or in its place a process by its key and its
 * tenant (the whole engine without either), the filters in the names `engine_list_incidents` takes
 * them by and the cursor of a later page.
 */
interface IncidentListRequestData {
  readonly processDefinitionId?: string | undefined
  readonly processDefinitionKey?: string | undefined
  readonly tenantId?: string | undefined
  readonly processInstanceId?: string | undefined
  readonly activityId?: string | undefined
  readonly incidentType?: string | undefined
  readonly incidentTimestampAfter?: string | undefined
  readonly incidentTimestampBefore?: string | undefined
  readonly after?: string | undefined
}

/** A page of rows, when it was read and the process it lists, if any. */
interface ListedPage {
  readonly asOf: Date
  readonly page: Page<Incident>
  readonly process: ProcessInTenant | undefined
}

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

/** What `request` asks the screens' builder: its version, its filter and its cursor. */
function askedOf(request: IncidentListRequestData) {
  const { processDefinitionId: version, after } = request
  return {
    definitionId: version === undefined ? undefined : DefinitionId(version),
    filter: filterOf(request),
    after: after === undefined ? undefined : PageCursor(after),
  }
}

/** The page of rows `request` asks for. */
async function readPage(
  { engine, runtime }: Reading,
  request: IncidentListRequestData,
): Promise<ListedPage> {
  await refuseIncidentTypeOfLaterVersion(engine, runtime, request.incidentType)
  const { processDefinitionKey: key, tenantId } = request
  const { definitionId, filter, after } = askedOf(request)
  const process =
    key === undefined ? undefined : await listedProcessOf(engine, { process: key, tenantId, after })
  const asOf = new Date()
  const page = await IncidentList.page(runtime, definitionId ?? process, after, filter)
  return { asOf, page, process }
}

const firstPage = floor(readPage)

const laterPage = view(readPage)

/**
 * An engine's incident list as a request asks for it: its first page and the processes each one
 * read in their floors' 30 s, a later page read each time.
 */
export const buildIncidentListData = view(
  async ({ engine }: Reading, request: IncidentListRequestData): Promise<IncidentListData> => {
    const { definitionId, filter, after } = askedOf(request)
    const [rows, processes] = await Promise.all([
      (after === undefined ? firstPage : laterPage)(engine, request),
      request.processDefinitionKey === undefined &&
      IncidentList.readsProcesses({ definitionId, filter, after })
        ? readEngineProcesses(engine)
        : undefined,
    ])
    const { definitions } = processes ?? {}
    const facts = { engine: engine.engineId, ...rows, definitionId, definitions }
    return ScreenJson.incidentList(IncidentList.of(facts))
  },
)
