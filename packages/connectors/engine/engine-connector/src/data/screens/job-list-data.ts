/**
 * An engine's open jobs over the engine a call resolved, in any dialect (#841, slice M6): a page of
 * 50, those without retries first and then by id, of the whole engine, of one version or of a
 * process across its versions in its tenant (the process its key names where no tenant is asked,
 * `listed-process.ts`), every open job or those without retries alone (`failedOnly`), after the
 * cursor of a later page, beside the counts of both on every page, by the screens' builder
 * (`JobList` of @miragon/pulse-screens/builder) over the engine contract's runtime of the engine
 * (`runtimeOf`), serialized by `ScreenJson`: the same JSON an editor's adapter builds from the same
 * answers (D2). What a job is follows the engine: Camunda 7's job executor's jobs, which an
 * engine-wide read holds outside any instance too, a cluster's jobs of every kind (engine-core's
 * README); a cluster's count stops at 10,000, Camunda 7's of a process or a version past 5,000
 * message jobs, each a lower bound (`atLeast`). The page and both counts are the list, so a
 * failure of any is the read's. Its first page with its counts stands on a floor of 30 s per caller
 * on Camunda 7, per engine on a cluster (`screen-floor.ts`), per arguments; a later page is read
 * each time, its counts with it, since its cursor belongs to the first page read before it.
 * The floor goes for every caller after a write tool answered on the engine (`dropOnWrite`), so the
 * model that set a job's retries reads the list anew. No page of the web app reads it yet: the
 * model's `engine_get_screen` (`screen` `jobs`, `json-forms.ts`) does, on the same floor. A
 * version's id or a cursor the engine's dialect cannot hold is refused before anything is read
 * (`dialect-arguments.ts`), for the feed as for the model's tool, which refuses it first in its own
 * names: a BPMN process id names no version on a cluster, whose job search would count exact zeros
 * for it.
 *
 * The cockpit's jobs view (`engine_jobs_data`) shows the same numbers of the same scope, with three
 * differences of a process's list: the view of a key alone spans the key's every tenant, where the
 * model's list reads the tenant its key names, as its instance and incident lists do; and on
 * Camunda 7 the view reads the job executor (`buildJobPanelData`), so a process's view also lists
 * and counts the key's jobs outside any instance, a timer start event's and a signal start event's
 * asynchronous one, which the contract's process scope leaves out (decision 22 of #841), and counts
 * by `/job/count`, exact past 5,000 message jobs, where the contract walks them to count those in
 * an instance and says a lower bound (`atLeast`) past them. The whole engine's lists hold the jobs
 * outside any instance in both, counted alike (`job-list-data.apart.test.ts`).
 */

import {
  BpmnProcessId,
  DefinitionId,
  PageCursor,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { JobListData } from "@miragon/pulse-screens"
import {
  JobList,
  type JobListModel,
  type JobScope,
  ScreenJson,
} from "@miragon/pulse-screens/builder"
import { dialectArgumentsOf } from "../../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { listedProcessOf } from "./listed-process.js"
import { screenFloor } from "./screen-floor.js"

/**
 * What the feed takes: the version (none for the whole engine), those without retries alone and the
 * cursor of a later page; the model's list takes in the version's place a process by its key and
 * its tenant.
 */
export interface JobListRequestData {
  readonly definitionId?: string | undefined
  readonly failedOnly?: boolean | undefined
  readonly after?: string | undefined
  readonly process?: string | undefined
  readonly tenantId?: string | undefined
}

/** A version's id or a cursor the engine's dialect cannot hold: no retry changes it. */
class JobListSelectionError extends Error {
  readonly code = "INVALID_SELECTION" as const

  constructor(message: string) {
    super(message)
    this.name = "JobListSelectionError"
  }
}

/** The first page's floor, which a write tool's answer on the engine drops. */
const pageFloor = screenFloor<JobListModel>({ dropOnWrite: true })

/** Refuses a version's id or a cursor `engine`'s dialect cannot hold, before anything is read. */
function refuseUnheld(engine: RuntimeEngine, { definitionId, after }: JobListRequestData): void {
  const dialect = dialectArgumentsOf(engine)
  if (definitionId !== undefined && !dialect.versionId(definitionId)) {
    throw new JobListSelectionError(
      `definitionId "${definitionId}" is no version on engine "${engine.engineId}": it takes ${dialect.versionIdIs}.`,
    )
  }
  if (after !== undefined && !dialect.jobCursor(after)) {
    throw new JobListSelectionError(
      `after "${after}" is no page cursor of engine "${engine.engineId}": it takes the next of the page before, as given.`,
    )
  }
}

/**
 * The job list of `request` on `engine`, read at `now`: its first page with its counts in the
 * floor's 30 s, a later page read each time.
 */
export async function buildJobListData(
  engine: RuntimeEngine,
  request: JobListRequestData,
  now: () => Date = () => new Date(),
): Promise<JobListData> {
  refuseUnheld(engine, request)
  const after = request.after === undefined ? undefined : PageCursor(request.after)
  const segment = request.failedOnly === true ? "withoutRetries" : "all"
  // One runtime for the call's reads: the process it names, the page and both counts.
  const runtime = runtimeOf(engine)
  const read = async (): Promise<JobListModel> => {
    const scope = await scopeOf(engine, runtime, request)
    const paging = after === undefined ? {} : { after }
    return JobList.read(engine.engineId, { scope, segment, ...paging }, runtime, now)
  }
  const model = after === undefined ? await pageFloor(engine, request, read) : await read()
  return ScreenJson.jobList(model)
}

/** The scope `request` names: a version, a process in its tenant, else the whole engine. */
async function scopeOf(
  engine: RuntimeEngine,
  runtime: ProcessRuntime,
  { definitionId, process, tenantId, after }: JobListRequestData,
): Promise<JobScope> {
  if (definitionId !== undefined) return { definitionId: DefinitionId(definitionId) }
  if (process === undefined) return {}
  const listed = await listedProcessOf(engine, runtime, { process, tenantId, after })
  return { bpmnProcessId: BpmnProcessId(process), tenantId: listed.tenantId }
}
