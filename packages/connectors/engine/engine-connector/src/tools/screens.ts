/**
 * The screens and boards as JSON for the model and for any page that renders them with
 * @miragon/pulse-blocks (owner decision 2026-11-24, #666): read-only model tools that return the
 * JSON form of a web app's screen or of a built board with the form's version, data only, no view
 * (`data/json-forms.ts`). D10 holds for the screens as UI: the web app's pages still read the
 * app-only `SCREEN_FEEDS`, and new engine UI of the chat is a cockpit route. Their marks are the
 * feeds': every dialect, a screen through the engine contract (`resolveRuntimeEngine`, a failed
 * read with the contract's failure as its code), a board over the engines it names, each by its
 * name. The model's lists on a Camunda 8 cluster are screens too (owner decision Q5 of #767,
 * 2026-11-30), while the `engine_list_*` tools stay Camunda 7's, whose names they take their ids
 * and filters by. Which screen takes what, and what it is refused, its entry says
 * (`data/screen-kinds.ts`).
 */

import type { BoardFiles } from "../board-files.js"
import { namedReads } from "../data/feeds.js"
import { readBoardForm, screenFormReader } from "../data/json-forms.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { getBoardInput, getScreenInput } from "../schemas/index.js"
import { ENGINE_GET_BOARD, ENGINE_GET_SCREEN } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

/** The screen and board tools, the board's over `boards` (none without ENGINE_BOARDS_DIR). */
export function registerScreenTools(register: EngineToolRegistrar, boards?: BoardFiles): void {
  register({
    name: ENGINE_GET_SCREEN,
    category: "screens",
    description:
      "A web app screen as JSON: engine (processes, " +
      "counts), process (versions' counts, one version's badges), instance (incidents, waits, " +
      "path, variables), find (by id; 20 by business key); lists, 50 a page: instances (scope " +
      "counts on page 1), incidents (open root; processes' counts on the unfiltered " +
      "page 1), jobs (open, without retries first, both counts per page; start events' only " +
      "engine-wide), tasks (open user tasks, oldest first, count per page; part: may miss " +
      "rows), causes (open root incidents by process and cause, newest first, read.complete " +
      "false: lower bounds; a cause named: its incidents). Check formatVersion.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // As the screen feeds: through the engine contract, an engine of every dialect.
    dialects: EVERY_DIALECT,
    inputSchema: { ...getScreenInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const read = screenFormReader(args)
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      return await read(engine).catch((error: unknown) => {
        throw contractToolError(error)
      })
    },
  })

  register({
    name: ENGINE_GET_BOARD,
    category: "screens",
    description:
      "A board as JSON, from the engines it names as engine_open_cockpit shows it. Check " +
      "formatVersion.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // As the board feed: the board names its engines, of every dialect, each by its name.
    dialects: EVERY_DIALECT,
    inputSchema: getBoardInput.shape,
    handler: (registry: EngineRegistry, { board }, call?: EngineCallContext) =>
      readBoardForm(
        boards,
        board,
        namedReads({ registry, boards }, { dialects: EVERY_DIALECT }, call).resolve,
      ),
  })
}
