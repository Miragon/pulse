/**
 * The JSON forms the model's screen and board tools hand on (`tools/screens.ts`, owner decision
 * 2026-11-24, #666): a web app screen's form (`@miragon/pulse-screens`) or a built board's
 * (`@miragon/pulse-board`), with the form's version, which a page checks before it renders the form
 * with @miragon/pulse-blocks. No builder of their own: a screen is read as its kind says
 * (`screen-kinds.ts`), a board by the builder its feed calls (`board-data.ts`) on that feed's floor
 * of 30 s per caller.
 */

import { type BoardData, BoardVocabulary } from "@miragon/pulse-board"
import { ScreenFormat } from "@miragon/pulse-screens"
import type { BoardFiles } from "../board-files.js"
import { WorkflowToolError } from "../lib/core-adapter/workflow-errors.js"
import {
  type ForeignIdKind,
  refuseForeignCursor,
  refuseForeignId,
} from "../lib/engine/dialect-arguments.js"
import { edgeView } from "../lib/engine/floor.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"
import type { ScreenKind } from "../schemas/index.js"
import { type BoardEngineResolver, boardOf, cachedBoardData } from "./board-data.js"
import {
  type ScreenArgs,
  type ScreenEntry,
  type ScreenForms,
  type ScreenParam,
  type ScreenParams,
  SCREENS,
} from "./screen-kinds.js"

/** The form of a screen of kind `K` as the tool returns it: which screen, the form's version, the form. */
interface FormOfKind<K extends ScreenKind> {
  readonly screen: K
  readonly formatVersion: number
  readonly data: ScreenForms[K]
}

/** A screen's JSON form as the tool returns it, told apart by its `screen`. */
export type ScreenFormData = { [K in ScreenKind]: FormOfKind<K> }[ScreenKind]

/** A built board as the tool returns it: its id, the form's version, when it was read, the form. */
export interface BoardFormData {
  readonly board: string
  readonly formatVersion: number
  readonly asOf: string
  readonly data: BoardData
}

/** Every id and filter of the tool's input, each once, in the order a refusal names them. */
const SCREEN_PARAMS: readonly ScreenParam[] = [
  ...new Set(Object.values(SCREENS).flatMap(({ takes }) => takes)),
]

/** The refusal of arguments their screen does not take or lacks: no retry changes them. */
const refused = (screen: ScreenKind, why: string) =>
  new WorkflowToolError("INVALID_SELECTION", `Screen ${screen} ${why}.`)

/**
 * The ids and filters `args` give their screen; refused where they name one it does not take, a
 * version's id beside a process's key, a tenant beside no process, or lack one it needs.
 */
function askedOf(args: ScreenArgs, { takes, needs }: ScreenEntry<unknown>): ScreenParams {
  const { screen, processDefinitionId, processDefinitionKey, tenantId } = args
  const given = SCREEN_PARAMS.filter((param) => args[param] !== undefined)
  const others = given.filter((param) => !takes.includes(param))
  if (others.length > 0) throw refused(screen, `takes no ${others.join(" or ")}`)
  if (processDefinitionId !== undefined && processDefinitionKey !== undefined) {
    throw refused(screen, "takes processDefinitionId or processDefinitionKey, not both")
  }
  const missing = needs.find((param) => args[param] === undefined)
  if (missing !== undefined) throw refused(screen, `needs ${missing}`)
  if (tenantId !== undefined && processDefinitionKey === undefined) {
    throw refused(screen, "takes tenantId with processDefinitionKey alone")
  }
  return Object.fromEntries(given.map((param) => [param, args[param]]))
}

/** What the ids that narrow a list name: one no engine of the dialect gives counts exact zeros. */
const NARROWING = {
  processDefinitionId: "version",
  processInstanceId: "instance",
  incidentType: "incident type",
} as const satisfies Partial<Record<ScreenParam, ForeignIdKind>>

/**
 * Refuses what `engine`'s dialect cannot hold of `asked` (`dialect-arguments.ts`): an id that
 * narrows a list and a list's cursor. The id a screen is about its own read refuses, as unknown.
 */
function refuseForeign(
  engine: RuntimeEngine,
  { needs, cursor, foreignInstance }: ScreenEntry<unknown>,
  asked: ScreenParams,
): void {
  for (const param of Object.keys(NARROWING) as (keyof typeof NARROWING)[]) {
    if (needs.includes(param)) continue
    const more = param === "processInstanceId" ? foreignInstance : undefined
    refuseForeignId(engine, NARROWING[param], asked[param], more)
  }
  if (cursor === undefined) return
  refuseForeignCursor(engine, asked.after, (dialect, after) => cursor(dialect, after, asked))
}

/**
 * How the screen `args` ask for is read on an engine. Arguments no engine changes are refused at
 * once, what the engine's dialect cannot hold before anything is read.
 */
export function screenFormReader<K extends ScreenKind>(
  args: ScreenArgs & { readonly screen: K },
): (engine: RuntimeEngine) => Promise<FormOfKind<K>> {
  const { screen } = args
  const entry = SCREENS[screen]
  const asked = askedOf(args, entry)
  return async (engine) => {
    refuseForeign(engine, entry, asked)
    const data = await edgeView(() => entry.read(engine, asked))
    return { screen, formatVersion: ScreenFormat.JSON_VERSION, data }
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
