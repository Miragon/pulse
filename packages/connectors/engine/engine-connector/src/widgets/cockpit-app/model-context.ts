import { camunda8Views } from "../../lib/shared/camunda8-scope.js"
import { enginesByEnvironment } from "../../lib/shared/environments.js"
import type { EngineWrites } from "../lib/engine-action.js"
import type { ViewContext } from "../lib/hand-off.js"
import type { CockpitView, EngineDialect } from "../../view-models.js"
import type { BoardStartData } from "../../view-models.board.js"
import { selectedEntity } from "../nav-core.js"
import type { BoardsOnlyEngine } from "./boards-only.js"
import type { ServerBoards } from "./landing.js"

/** What the model hears of a Camunda 7 engine, before what it may offer there. */
const CAMUNDA_7 =
  "The operator is in the consolidated engine cockpit; navigation is client-side " +
  "(definitions → instances → instance). "

/**
 * What the model hears of a Camunda 8 cluster: read-only, or one that takes the contract's writes,
 * the retry (#842 S6) and the variable change (S9), under admin the cancel of a root instance too
 * (S8).
 */
const CLUSTER_READ_ONLY =
  "The operator is in the consolidated engine cockpit on a Camunda 8 cluster, which Pulse " +
  "reads and never changes; navigation is client-side. Offer analysis or a ticket draft " +
  "when relevant."
const CLUSTER_RETRIES =
  "The operator is in the consolidated engine cockpit on a Camunda 8 cluster, where Pulse " +
  "retries an incident of a job without retries or sets an instance's own variable, and " +
  "changes nothing else; navigation is " +
  "client-side. Offer analysis, a retry where one helps, or a ticket draft when relevant."
const CLUSTER_CANCELS =
  "The operator is in the consolidated engine cockpit on a Camunda 8 cluster, where Pulse " +
  "retries an incident of a job without retries, sets an instance's own variable or cancels a " +
  "root instance, and changes nothing else; navigation is client-side. Offer analysis, a retry " +
  "where one helps, or a ticket draft when relevant."

/**
 * The view was navigated client-side: no chat turn tells the model. A list narrowed to a tenant
 * names it (`onlyTenant`), the runs in none as `withoutTenantId`, since an absent id names nothing.
 * The model is offered no change this connection cannot make (`useEngineWrites`: the engine's
 * profile, the toolset and the host), and hears the views that read a Camunda 8 cluster
 * (`dialect` c8, `camunda8Views`).
 */
export function cockpitContext(
  engineId: string,
  current: CockpitView,
  dialect: EngineDialect | undefined,
  { writable, cancels }: EngineWrites,
): ViewContext {
  const selected = selectedEntity(current)
  const cluster = dialect === "c8"
  return {
    summary: cluster
      ? writable
        ? cancels
          ? CLUSTER_CANCELS
          : CLUSTER_RETRIES
        : CLUSTER_READ_ONLY
      : CAMUNDA_7 +
        (writable
          ? cancels
            ? "Offer analysis, a modification or migration plan,"
            : "Offer analysis, a retry or a variable change where one helps,"
          : "Pulse only reads this engine. Offer analysis") +
        " or a ticket draft when relevant.",
    ids: {
      engine: engineId,
      incidentId: selected.incidentId,
      processInstanceId: selected.processInstanceId,
      processDefinitionKey: selected.processDefinitionKey,
      tenantId: selected.tenantId,
      onlyTenant: selected.onlyTenant,
    },
    facts: {
      view: current.section,
      ...(selected.onlyTenant === null ? { withoutTenantId: true } : {}),
      dialect: cluster ? dialect : undefined,
      readOnly: !writable,
      cockpitViews: cluster ? camunda8Views() : undefined,
    },
  }
}

/**
 * The open engine's profile is refused (`RefusedEngineGate`): its reason is the view's one state,
 * so the model offers no work on it, since every call to it fails the same way.
 */
export function refusedEngineContext(engineId: string): ViewContext {
  return {
    summary:
      "The operator opened an engine in the engine cockpit whose profile the server refused: " +
      "every read and write to it fails until whoever runs the server fixes the profile, and the " +
      "view shows only that reason. Offer no analysis or change on this engine; another engine " +
      "can still be opened.",
    ids: { engine: engineId },
    facts: { profileRefused: true },
  }
}

/**
 * The open engine speaks another dialect, which the route on screen does not read
 * (`BoardsOnlyEngineGate`): the view reads nothing of it and names the cockpit's views that do and
 * the boards that show it, by their ids. The server still reads its screens and boards as JSON for
 * the chat, by the tools the module instructions name (a model context names none,
 * scripts/hand-off-refs.test.mjs), so the model is not told to refuse them; the views that show it
 * here are its marks' (`camunda8Views`), as the instructions name them.
 */
export function boardsOnlyEngineContext(engineId: string, engine: BoardsOnlyEngine): ViewContext {
  return {
    summary:
      "The operator opened a view of the engine cockpit that does not read this engine, which " +
      "speaks another engine API: the view shows the cockpit's views that read it (cockpitViews) " +
      "and the boards that name it. Its screens and boards still reach the chat as JSON.",
    ids: { engine: engineId },
    facts: {
      cockpitViews: camunda8Views(),
      dialect: engine.dialect,
      boardCount: engine.boards.length,
      ...(engine.boards.length > 0 ? { boards: [...engine.boards] } : {}),
    },
  }
}

/**
 * No engine is open: the engine ids are facts, not an `engine` to pin. The boards the picker
 * lists (ENGINE_BOARDS_DIR) are facts too, by their ids; their titles are the operator's text and
 * stay out. The view is the landing's, as `engine_open_cockpit` names it.
 */
export function landingContext(
  engineGroups: Array<{ id: string; engines: Array<{ id: string }> }>,
  boards: ServerBoards | null = null,
  partlyRead: readonly string[] = [],
): ViewContext {
  return {
    summary:
      "The operator is on the engine cockpit's landing, its engine picker: no engine is open " +
      "yet, so nothing on screen is scoped to one engine. Before an engine-specific answer, ask " +
      "which engine they mean, or pass `engine` explicitly.",
    facts: {
      view: "landing",
      engines: engineGroups.flatMap((g) => g.engines.map((e) => e.id)),
      environments: enginesByEnvironment(engineGroups),
      ...(boards && {
        boards: boards.boards.map((board) => board.id),
        refusedBoards: boards.refusedBoards.map((board) => board.id),
      }),
      // The engines some view of the cockpit does not read (Camunda 8 clusters), and the views that
      // read them: another view's call to one is refused.
      ...(partlyRead.length > 0
        ? { camunda8Engines: [...partlyRead], camunda8Views: camunda8Views() }
        : {}),
    },
  }
}

/** Never a ranking: engines run different processes. */
export function fleetContext(
  engineGroups: Array<{ id: string; engines: Array<{ id: string }> }>,
): ViewContext {
  return {
    summary:
      "The operator is in the engine cockpit's CROSS-ENGINE mode — an overview across engines, " +
      "not a ranking between them (they run different processes). Drilling into an engine opens " +
      "its single-engine cockpit.",
    ids: { engine: engineGroups.flatMap((g) => g.engines.map((e) => e.id)) },
    facts: { environments: enginesByEnvironment(engineGroups) },
  }
}

/**
 * A board: the engines it names, a list of `engine`s, each in its state; the board's title is the
 * operator's text from its file, fenced. The tiles' numbers were the tool's facts when it opened.
 */
export function boardContext(board: string, data: BoardStartData): ViewContext {
  const failed = data.engines.filter((engine) => engine.state !== "ready")
  return {
    summary:
      "The operator is viewing a board in the engine cockpit: tiles of counts, instances, " +
      "incidents and a diagram, read from the engines the board names, each engine in its own " +
      "state; a number that was not read shows as missing, never 0. Navigation is client-side: " +
      "a tile opens the engine's own view.",
    ids: { board, engine: data.engines.map((engine) => engine.name) },
    facts: {
      view: "board",
      asOf: data.asOf,
      engines: data.engines.length,
      enginesNotRead: failed.length,
      tiles: data.rows.flat().length,
      refusedTiles: data.rows.flat().filter((tile) => tile.kind === "refused").length,
    },
    untrusted: [{ label: "Board title", text: data.title }],
  }
}
