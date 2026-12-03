/**
 * An engine's open root incidents over the engine a call resolved, in any dialect (#767, slice
 * A4): a page of 50, newest first, of the whole engine, of one version or of a process across its
 * versions in its tenant (B7: the process its key names where no tenant is asked,
 * `listed-process.ts`), after the cursor of a
 * later page, and beside the whole engine's first page the processes that hold them with their
 * counts and their sum, by the screens' builder (`IncidentList` of @miragon/pulse-screens/builder)
 * over the engine contract's runtime of the engine (`runtimeOf`), serialized by `ScreenJson`: the
 * same JSON an editor's adapter builds from the same answers (D2). Incidents are open root
 * incidents (D2, `COUNT_TERMS`): Camunda 7's search drops the copy a call activity holds of a
 * called instance's incident (c7-core's `isRootIncident`), a Camunda 8 cluster raises none; the
 * counts are the engine's per process (`listDefinitions`: Camunda 7's definition statistics with
 * the root incidents, a cluster's incident count per process, a lower bound where it stopped
 * counting), never counted from the rows. The rows and the processes are the list, so a failure
 * of either is the read's. Both load the engine's database, so each stands on a floor of 30 s per caller
 * (`screen-floor.ts`): the processes on the engine screen's own (`readEngineProcesses`), which a
 * page reading both shares, the first page of rows on this feed's per arguments; a later page is
 * read each time, since its cursor belongs to the first page read before it. Both floors go for
 * every caller after a write tool answered on the engine (`dropOnWrite`), so the model that
 * resolved an incident or set a job's retries reads the list anew, as it reads the health. The
 * list is as old as the older of its reads. No page of the web app reads it yet: the model's
 * `engine_get_screen` (`screen` `incidents`, `json-forms.ts`) does, on the same floors.
 */

import { DefinitionId, type Incident, type Page, PageCursor } from "@miragon/pulse-engine-core"
import type { IncidentListData } from "@miragon/pulse-screens"
import { IncidentList, type ProcessInTenant, ScreenJson } from "@miragon/pulse-screens/builder"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { readEngineProcesses } from "./engine-screen-data.js"
import { listedProcessOf } from "./listed-process.js"
import { screenFloor } from "./screen-floor.js"

/**
 * What the feed takes: the version (none for the whole engine) and the cursor of a later page; the
 * model's list takes in the version's place a process by its key and its tenant.
 */
export interface IncidentListRequestData {
  readonly definitionId?: string | undefined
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

/** The first page's floor, which a write tool's answer on the engine drops, as the processes'. */
const pageFloor = screenFloor<ListedPage>({ dropOnWrite: true })

/** The older of two times. */
const older = (left: Date, right: Date | undefined): Date =>
  right === undefined || left <= right ? left : right

/**
 * The incident list of `request` on `engine`, read at `now`: its first page and the processes each
 * one read in their floors' 30 s, a later page read each time.
 */
export async function buildIncidentListData(
  engine: RuntimeEngine,
  request: IncidentListRequestData,
  now: () => Date = () => new Date(),
): Promise<IncidentListData> {
  const definitionId =
    request.definitionId === undefined ? undefined : DefinitionId(request.definitionId)
  const after = request.after === undefined ? undefined : PageCursor(request.after)
  // One runtime for the call's reads: the page, the process it names and the processes.
  const runtime = runtimeOf(engine)
  const readPage = async (): Promise<ListedPage> => {
    const { process: key, tenantId } = request
    const process =
      key === undefined
        ? undefined
        : await listedProcessOf(engine, runtime, { process: key, tenantId, after })
    const asOf = now()
    const page = await IncidentList.page(runtime, definitionId ?? process, after)
    return process === undefined ? { asOf, page } : { asOf, page, process }
  }
  const [rows, processes] = await Promise.all([
    after === undefined ? pageFloor(engine, request, readPage) : readPage(),
    request.process === undefined && IncidentList.readsProcesses({ definitionId, after })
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
