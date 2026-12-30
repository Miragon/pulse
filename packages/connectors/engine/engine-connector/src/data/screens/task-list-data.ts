/**
 * An engine's open user tasks over the engine a call resolved, in any dialect (#841, slice U6),
 * `engine_get_screen`'s kind `tasks` (`screen-kinds.ts`): a page of 50, the oldest first, of the
 * work asked (`listed-work.ts`), beside their count on every page, by the screens' builder
 * (`TaskList` of @miragon/pulse-screens/builder) over the engine contract's runtime its floor or
 * view hands it, serialized by `ScreenJson`: the same JSON an editor's adapter builds from the same
 * answers (D2). What an open task is follows the engine (engine-core's README): Camunda 7's tasks
 * of its task query, which an engine-wide read holds outside any instance too (a standalone task, a
 * case task), a cluster's Camunda user tasks and job-worker user tasks; a cluster's search lists
 * the first alone, so a scope that holds a job-worker task counts more tasks than its pages list,
 * and each of its pages says it holds a part (`part`), its rows may miss some. A cluster's count
 * stops at 10,000, Camunda 7's of an element alone past 5,000 tasks, each a lower bound
 * (`openTasksAtLeast`). The page and the count are the list, so a failure of either is the read's.
 * Its first page with its count stands on a floor of 30 s per caller on Camunda 7, per engine on a
 * cluster (`floor`), per arguments; a later page is read each time, its count with it, since its
 * cursor belongs to the first page read before it. The floor goes for every caller after a write on
 * the engine, so the model that completed a task reads the list anew.
 */

import type { TaskListData } from "@miragon/pulse-screens"
import { ScreenJson, TaskList, type TaskListModel } from "@miragon/pulse-screens/builder"
import { floor, type Reading, view } from "../../lib/engine/floor.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { listedWorkOf, type ListedWorkRequest } from "./listed-work.js"

/** The page of tasks `request` asks for, with their count. */
async function readPage(
  { engine, runtime }: Reading,
  request: ListedWorkRequest,
): Promise<TaskListModel> {
  const asked = await listedWorkOf(engine, request)
  return TaskList.read(engine.engineId, asked, runtime, () => new Date())
}

const firstPage = floor(readPage)

const laterPage = view(readPage)

/**
 * The task list of `request` on `engine`: its first page with its count in the floor's 30 s, a
 * later page read each time.
 */
export async function buildTaskListData(
  engine: RuntimeEngine,
  request: ListedWorkRequest,
): Promise<TaskListData> {
  const page = request.after === undefined ? firstPage : laterPage
  return ScreenJson.taskList(await page(engine, request))
}
