/**
 * An engine's open user tasks over the engine a call resolved, in any dialect (#841, slice U6): a
 * page of 50, the oldest first, of the whole engine, of one version, of a process across its
 * versions in its tenant (the process its key names where no tenant is asked, `listed-process.ts`),
 * at one element or of one instance, each beside the others where asked, after the cursor of a
 * later page, beside their count on every page, by the screens' builder (`TaskList` of
 * @miragon/pulse-screens/builder) over the engine contract's runtime of the engine (`runtimeOf`),
 * serialized by `ScreenJson`: the same JSON an editor's adapter builds from the same answers (D2).
 * What an open task is follows the engine (engine-core's README): Camunda 7's tasks of its task
 * query, which an engine-wide read holds outside any instance too (a standalone task, a case task),
 * a cluster's Camunda user tasks and job-worker user tasks; a cluster's search lists the first
 * alone, so a scope that holds a job-worker task counts more tasks than its pages list, and each
 * of its pages says it holds a part (`part`), its rows may miss some. A cluster's count stops at
 * 10,000, Camunda 7's of an element alone past 5,000 tasks, each a lower bound
 * (`openTasksAtLeast`). The page and the count are the list, so a failure of either is the read's.
 * Its first page with its count stands on a floor of 30 s per caller on Camunda 7, per engine on a
 * cluster (`screen-floor.ts`), per arguments; a later page is read each time, its count with it,
 * since its cursor belongs to the first page read before it. The floor goes for every caller after
 * a write tool answered on the engine (`dropOnWrite`), so the model that completed a task reads the
 * list anew. No page of the web app reads it yet: the model's `engine_get_screen` (`screen`
 * `tasks`, `json-forms.ts`) does, on the same floor. A version's id, an instance's id or a cursor
 * the engine's dialect cannot hold is refused before anything is read (`dialect-arguments.ts`),
 * for the feed as for the model's tool, which refuses it first in its own names: a BPMN process id
 * names no version on a cluster, nor an engine id an instance, whose task search would count exact
 * zeros for it.
 */

import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  PageCursor,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { TaskListData } from "@miragon/pulse-screens"
import {
  ScreenJson,
  TaskList,
  type TaskListModel,
  type TaskScope,
} from "@miragon/pulse-screens/builder"
import { dialectArgumentsOf } from "../../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { listedProcessOf } from "./listed-process.js"
import { screenFloor } from "./screen-floor.js"

/**
 * What the feed takes: the version (none for the whole engine), the element, the instance and the
 * cursor of a later page; the model's list takes in the version's place a process by its key and
 * its tenant too.
 */
export interface TaskListRequestData {
  readonly definitionId?: string | undefined
  readonly element?: string | undefined
  readonly instance?: string | undefined
  readonly after?: string | undefined
  readonly process?: string | undefined
  readonly tenantId?: string | undefined
}

/** A version's or an instance's id or a cursor the engine's dialect cannot hold: no retry changes it. */
class TaskListSelectionError extends Error {
  readonly code = "INVALID_SELECTION" as const

  constructor(message: string) {
    super(message)
    this.name = "TaskListSelectionError"
  }
}

/** The first page's floor, which a write tool's answer on the engine drops. */
const pageFloor = screenFloor<TaskListModel>({ dropOnWrite: true })

/** Refuses an id or a cursor `engine`'s dialect cannot hold, before anything is read. */
function refuseUnheld(engine: RuntimeEngine, request: TaskListRequestData): void {
  const { definitionId, instance, after } = request
  const dialect = dialectArgumentsOf(engine)
  const on = `engine "${engine.engineId}": it takes`
  if (definitionId !== undefined && !dialect.versionId(definitionId)) {
    throw new TaskListSelectionError(
      `definitionId "${definitionId}" is no version on ${on} ${dialect.versionIdIs}.`,
    )
  }
  if (instance !== undefined && !dialect.instanceId(instance)) {
    throw new TaskListSelectionError(
      `instance "${instance}" is no instance on ${on} ${dialect.instanceIdIs}.`,
    )
  }
  if (after !== undefined && !dialect.taskCursor(after)) {
    throw new TaskListSelectionError(
      `after "${after}" is no page cursor of ${on} the next of the page before, as given.`,
    )
  }
}

/**
 * The task list of `request` on `engine`, read at `now`: its first page with its count in the
 * floor's 30 s, a later page read each time.
 */
export async function buildTaskListData(
  engine: RuntimeEngine,
  request: TaskListRequestData,
  now: () => Date = () => new Date(),
): Promise<TaskListData> {
  refuseUnheld(engine, request)
  const after = request.after === undefined ? undefined : PageCursor(request.after)
  // One runtime for the call's reads: the process it names, the page and the count.
  const runtime = runtimeOf(engine)
  const read = async (): Promise<TaskListModel> => {
    const scope = await scopeOf(engine, runtime, request)
    const paging = after === undefined ? {} : { after }
    return TaskList.read(engine.engineId, { scope, ...paging }, runtime, now)
  }
  const model = after === undefined ? await pageFloor(engine, request, read) : await read()
  return ScreenJson.taskList(model)
}

/**
 * The scope `request` names: a version or a process in its tenant (else the whole engine), each
 * narrowed to the element and the instance it names.
 */
async function scopeOf(
  engine: RuntimeEngine,
  runtime: ProcessRuntime,
  request: TaskListRequestData,
): Promise<TaskScope> {
  const { element, instance } = request
  const narrowed = {
    ...(element === undefined ? {} : { elementId: ElementId(element) }),
    ...(instance === undefined ? {} : { instanceId: InstanceId(instance) }),
  }
  return { ...(await processScopeOf(engine, runtime, request)), ...narrowed }
}

/** The version or the process in its tenant `request` names; none for the whole engine. */
async function processScopeOf(
  engine: RuntimeEngine,
  runtime: ProcessRuntime,
  { definitionId, process, tenantId, after }: TaskListRequestData,
): Promise<TaskScope> {
  if (definitionId !== undefined) return { definitionId: DefinitionId(definitionId) }
  if (process === undefined) return {}
  const listed = await listedProcessOf(engine, runtime, { process, tenantId, after })
  return { bpmnProcessId: BpmnProcessId(process), tenantId: listed.tenantId }
}
