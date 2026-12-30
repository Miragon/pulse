/**
 * An engine's open jobs over the engine a call resolved, in any dialect (#841, slice M6),
 * `engine_get_screen`'s kind `jobs` (`screen-kinds.ts`): a page of 50, those without retries first
 * and then by id, of the work asked (`listed-work.ts`), every open job or those without retries
 * alone (`failedOnly`), beside the counts of both on every page, by the screens' builder (`JobList`
 * of @miragon/pulse-screens/builder) over the engine contract's runtime its floor or view hands it,
 * serialized by `ScreenJson`: the same JSON an editor's adapter builds from the same answers (D2).
 * What a job is follows the engine: Camunda 7's job executor's jobs, which an engine-wide read
 * holds outside any instance too, a cluster's jobs of every kind (engine-core's README); a
 * cluster's count stops at 10,000, Camunda 7's of a process or a version past 5,000 message jobs,
 * each a lower bound (`atLeast`). The page and both counts are the list, so a failure of any is the
 * read's. Its first page with its counts stands on a floor of 30 s per caller on Camunda 7, per
 * engine on a cluster (`floor`), per arguments; a later page is read each time, its counts with it,
 * since its cursor belongs to the first page read before it. The floor goes for every caller after
 * a write on the engine, so the model that set a job's retries reads the list anew. A list scoped
 * to a process, a version, an element or an instance holds only jobs in an instance (the contract's
 * job scope), so on Camunda 7 none of a timer start event or a signal start event's asynchronous
 * throw, which the whole engine's list holds; the tool's description says so.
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

import type { JobListData } from "@miragon/pulse-screens"
import { JobList, type JobListModel, ScreenJson } from "@miragon/pulse-screens/builder"
import { floor, type Reading, view } from "../../lib/engine/floor.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { listedWorkOf, type ListedWorkRequest } from "./listed-work.js"

/** The work whose jobs are listed, and whether those without retries alone. */
interface JobListRequestData extends ListedWorkRequest {
  readonly failedOnly?: boolean | undefined
}

/** The page of jobs `request` asks for, with both counts. */
async function readPage(
  { engine, runtime }: Reading,
  request: JobListRequestData,
): Promise<JobListModel> {
  const segment = request.failedOnly === true ? "withoutRetries" : "all"
  const asked = { ...(await listedWorkOf(engine, request)), segment } as const
  return JobList.read(engine.engineId, asked, runtime, () => new Date())
}

const firstPage = floor(readPage)

const laterPage = view(readPage)

/**
 * The job list of `request` on `engine`: its first page with its counts in the floor's 30 s, a
 * later page read each time.
 */
export async function buildJobListData(
  engine: RuntimeEngine,
  request: JobListRequestData,
): Promise<JobListData> {
  const page = request.after === undefined ? firstPage : laterPage
  return ScreenJson.jobList(await page(engine, request))
}
