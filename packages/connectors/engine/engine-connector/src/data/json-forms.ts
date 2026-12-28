/**
 * The JSON forms the model's screen and board tools hand on (`tools/screens.ts`, owner decision
 * 2026-11-24, #666): a web app screen's form (`@miragon/pulse-screens`) or a built board's
 * (`@miragon/pulse-board`), with the form's version, which a page checks before it renders the form
 * with @miragon/pulse-blocks. No builder of their own: each is read by the builder its feed calls
 * (`screens/*-screen-data.ts`, `board-data.ts`), the engine and process screens and a board on that
 * feed's floor of 30 s per caller and arguments, so a caller asking alike through the tool and the
 * feed costs the engine one read; an instance's screen has no floor, as its feed has none, and is
 * read anew on every call. The instance list and the search are their feeds' whole payloads, on
 * their floors (the list's first page, the search's searches and the history's gap); the list takes
 * no version beside the feed's too, the whole engine, and names the gap of a Camunda 7 engine's
 * history, which the web app shows beside it (`screens/instance-list-form.ts`). So is an engine's
 * or a version's incident list, on its feed's floors (its first page's rows, the engine screen's
 * processes), a job list, on its feed's floor (its first page with both counts: per caller on
 * Camunda 7, per engine on a cluster), and a task list alike (its first page with its count). What
 * only the web app reads beside a form (its link into the engine's web app, a card's cause in the
 * cockpit) stays out, so `data` is the form and nothing else.
 *
 * The incident list's filters (#841 M5) are its feed's arguments too, so a filtered first page
 * stands on the same floor for the model and a page. So are the cause list's (#671 S5), whose
 * answer is built per call over the floors of its reads (the engine screen's processes, the walk of
 * the newest incidents, the count at a cause's element), which the model and a page share.
 */

import { type BoardData, BoardVocabulary } from "@miragon/pulse-board"
import {
  type CauseListData,
  type EngineScreenData,
  type FindScreenData,
  type IncidentListData,
  type InstanceScreenData,
  type JobListData,
  type ProcessScreenData,
  ScreenFormat,
  type TaskListData,
} from "@miragon/pulse-screens"
import type { BoardFiles } from "../board-files.js"
import { edgeView } from "../lib/engine/floor.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"
import { type BoardEngineResolver, boardOf, cachedBoardData } from "./board-data.js"
import { buildCauseListData, type CauseListRequestData } from "./screens/cause-list-data.js"
import { buildEngineScreenData } from "./screens/engine-screen-data.js"
import { buildFindData } from "./screens/find-data.js"
import {
  buildIncidentListData,
  type IncidentListRequestData,
} from "./screens/incident-list-data.js"
import {
  buildInstanceListForm,
  type InstanceListFormData,
  type InstanceListFormRequest,
} from "./screens/instance-list-form.js"
import { buildInstanceScreenData } from "./screens/instance-screen-data.js"
import { buildJobListData, type JobListRequestData } from "./screens/job-list-data.js"
import { buildProcessScreenData } from "./screens/process-screen-data.js"
import { buildTaskListData, type TaskListRequestData } from "./screens/task-list-data.js"

/** A screen's JSON form as the tool returns it: which screen, the form's version, the form. */
export type ScreenFormData =
  | { readonly screen: "engine"; readonly formatVersion: number; readonly data: EngineScreenData }
  | { readonly screen: "process"; readonly formatVersion: number; readonly data: ProcessScreenData }
  | {
      readonly screen: "instance"
      readonly formatVersion: number
      readonly data: InstanceScreenData
    }
  | {
      readonly screen: "instances"
      readonly formatVersion: number
      readonly data: InstanceListFormData
    }
  | { readonly screen: "find"; readonly formatVersion: number; readonly data: FindScreenData }
  | {
      readonly screen: "incidents"
      readonly formatVersion: number
      readonly data: IncidentListData
    }
  | { readonly screen: "jobs"; readonly formatVersion: number; readonly data: JobListData }
  | { readonly screen: "tasks"; readonly formatVersion: number; readonly data: TaskListData }
  | { readonly screen: "causes"; readonly formatVersion: number; readonly data: CauseListData }

/** A built board as the tool returns it: its id, the form's version, when it was read, the form. */
export interface BoardFormData {
  readonly board: string
  readonly formatVersion: number
  readonly asOf: string
  readonly data: BoardData
}

/** The screen a call asks for, with the ids it reads by. */
export type ScreenFormTarget =
  | { readonly screen: "engine" }
  | {
      readonly screen: "process"
      readonly process: string
      readonly tenantId?: string | undefined
      readonly version?: number | undefined
    }
  | { readonly screen: "instance"; readonly instanceId: string }
  | { readonly screen: "instances"; readonly list: InstanceListFormRequest }
  | { readonly screen: "find"; readonly text: string }
  | { readonly screen: "incidents"; readonly list: IncidentListRequestData }
  | { readonly screen: "jobs"; readonly list: JobListRequestData }
  | { readonly screen: "tasks"; readonly list: TaskListRequestData }
  | { readonly screen: "causes"; readonly causes: CauseListRequestData }

/** A feed's payload without what only the web app reads beside the form: the form alone. */
function formOf<T extends object, K extends keyof T>(payload: T, extras: readonly K[]): Omit<T, K> {
  const kept = Object.entries(payload).filter(
    ([key]) => !(extras as readonly PropertyKey[]).includes(key),
  )
  return Object.fromEntries(kept) as Omit<T, K>
}

/** The screens whose form is their feed's whole payload: the lists and the search. */
type ListTarget = Exclude<ScreenFormTarget, { readonly screen: "engine" | "process" | "instance" }>

/** The JSON form of the list or search `target` on `engine`: its feed's payload, one `edgeView`. */
async function readListForm(
  engine: RuntimeEngine,
  target: ListTarget,
  formatVersion: number,
): Promise<ScreenFormData> {
  switch (target.screen) {
    case "instances":
      return {
        screen: "instances",
        formatVersion,
        data: await edgeView(() => buildInstanceListForm(engine, target.list)),
      }
    case "find":
      return {
        screen: "find",
        formatVersion,
        data: await edgeView(() => buildFindData(engine, target.text)),
      }
    case "incidents":
      return {
        screen: "incidents",
        formatVersion,
        data: await edgeView(() => buildIncidentListData(engine, target.list)),
      }
    case "jobs":
      return {
        screen: "jobs",
        formatVersion,
        data: await edgeView(() => buildJobListData(engine, target.list)),
      }
    case "tasks":
      return {
        screen: "tasks",
        formatVersion,
        data: await edgeView(() => buildTaskListData(engine, target.list)),
      }
    case "causes":
      return {
        screen: "causes",
        formatVersion,
        data: await edgeView(() => buildCauseListData(engine, target.causes)),
      }
  }
}

/** The JSON form of `target` on `engine`, read as its feed reads it, without the feed's extras. */
export async function readScreenForm(
  engine: RuntimeEngine,
  target: ScreenFormTarget,
): Promise<ScreenFormData> {
  const formatVersion = ScreenFormat.JSON_VERSION
  switch (target.screen) {
    case "engine": {
      const data = formOf(await edgeView(() => buildEngineScreenData(engine)), ["webApp"])
      return { screen: "engine", formatVersion, data }
    }
    case "process": {
      const { process, tenantId, version } = target
      const request = { process, tenantId, version }
      const screen = await edgeView(() => buildProcessScreenData(engine, request))
      const data = formOf(screen, ["webApp", "versionsAnsweredAt"])
      return { screen: "process", formatVersion, data }
    }
    case "instance": {
      const screen = await edgeView(() => buildInstanceScreenData(engine, target.instanceId))
      return { screen: "instance", formatVersion, data: formOf(screen, ["webApp", "causes"]) }
    }
    default:
      return readListForm(engine, target, formatVersion)
  }
}

/**
 * The board `board` names among `files`, read as the board feed reads it (its engines resolved by
 * name under the call, the build kept 30 s per caller), its read time beside its form.
 */
export async function readBoardForm(
  files: BoardFiles | undefined,
  board: string,
  resolve: BoardEngineResolver,
): Promise<BoardFormData> {
  const { asOf, ...data } = await cachedBoardData(boardOf(files, board), resolve)
  return { board, formatVersion: BoardVocabulary.JSON_VERSION, asOf, data }
}
