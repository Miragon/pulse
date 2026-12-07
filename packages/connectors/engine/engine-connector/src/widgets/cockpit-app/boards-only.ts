import type { CockpitEngineInfo, CockpitSection, EngineDialect } from "../../view-models.js"
import type { ListedBoard } from "../../view-models.board.js"
import { ROUTE_DIALECTS, routeServes } from "../../view-models.dialects.js"

/**
 * An engine as the cockpit lists it: its id and environment, and what the start data of
 * `engine_open_cockpit` or the engine list says of its dialect.
 */
export type CockpitEngine = Pick<
  CockpitEngineInfo,
  "id" | "dialect" | "webAppUrl" | "boards" | "refused"
> & {
  environment?: string
}

/** The sections of the cockpit's head, in its order: the routes an engine is entered at. */
const HEAD_SECTIONS: readonly CockpitSection[] = ["overview", "incidents", "jobs"]

/** A dialect some route of the chat's cockpit does not read: every dialect but Camunda 7's. */
type BoardsOnlyDialect = Exclude<EngineDialect, "c7">

/** Its product and its web app by their names, the same in every language. */
const DIALECT_NAMES: Readonly<Record<BoardsOnlyDialect, { product: string; webApp: string }>> = {
  c8: { product: "Camunda 8", webApp: "Operate" },
}

/**
 * An engine of another dialect, as a route that does not read it says it: its dialect, its
 * product, its web app with its address where the profile names one, the ids of the boards that
 * name it, and the head's sections that read it (`served`).
 */
export interface BoardsOnlyEngine {
  dialect: BoardsOnlyDialect
  product: string
  webApp: string
  webAppUrl?: string
  boards: readonly string[]
  served: readonly CockpitSection[]
}

/**
 * What the cockpit says of an engine of another dialect on a route that does not read it; null
 * for one every route reads: Camunda 7, or a refused profile, whose dialect is unread.
 */
export function boardsOnlyOf(engine: CockpitEngine | undefined): BoardsOnlyEngine | null {
  if (engine?.dialect === undefined || engine.dialect === "c7") return null
  const { webAppUrl, boards = [], dialect } = engine
  return {
    dialect,
    ...DIALECT_NAMES[dialect],
    ...(webAppUrl === undefined ? {} : { webAppUrl }),
    boards,
    served: HEAD_SECTIONS.filter((section) => routeServes(section, dialect)),
  }
}

/**
 * The gate of the route of `section`, per section: the engine as its one state says it where
 * that route's mark does not serve its dialect (`routeServes`, ROUTE_DIALECTS), else null and the route renders.
 */
export function boardsOnlyAt(
  engine: CockpitEngine | undefined,
  section: CockpitSection,
): BoardsOnlyEngine | null {
  return routeServes(section, engine?.dialect) ? null : boardsOnlyOf(engine)
}

/**
 * Whether the cockpit shows `engine` without any section: its profile refused (`refused`), or no
 * head section's route serves its dialect. Such an engine's trail names it alone and its place is
 * its id. An engine some head section serves keeps its sections, crumbs and place on a route that
 * does not serve it (a Camunda 8 cluster's incident view, which it opens at its instance instead,
 * #767), whose one state shows under them.
 */
export function withoutSections(engine: CockpitEngine | undefined, refused: boolean): boolean {
  return refused || !HEAD_SECTIONS.some((section) => routeServes(section, engine?.dialect))
}

/**
 * Every route serves its dialect (ROUTE_DIALECTS), so the cross-engine view reads and sums it too;
 * an engine some route does not serve it leaves out: a Camunda 8 cluster, whose incident view stays
 * Camunda 7's (it opens a cluster's incident at its instance, `START_REROUTED`), as does the
 * cross-engine view's job backlog (`engine_job_backlog_data`), the Camunda 7 job executor's.
 */
export function readsWhole(engine: CockpitEngine): boolean {
  return (Object.keys(ROUTE_DIALECTS) as CockpitSection[]).every((section) =>
    routeServes(section, engine.dialect),
  )
}

/** An engine as `engine_list_engines` names it: its dialect, and its web app as written. */
export interface ListedEngineFacts {
  id: string
  dialect?: EngineDialect
  cockpitUrl?: string
}

/**
 * What the engine list says of an engine's dialect, as the start data says it: another dialect's
 * web app (the profile's `cockpitUrl`, which the profile format holds to http(s)) and the ids of
 * the listed boards that name it. Nothing for a refused profile, whose dialect is unread.
 */
export function dialectFactsOf(
  { id, dialect, cockpitUrl }: ListedEngineFacts,
  boards: readonly ListedBoard[],
): Pick<CockpitEngine, "dialect" | "webAppUrl" | "boards"> {
  if (dialect === undefined || dialect === "c7") return dialect === undefined ? {} : { dialect }
  return {
    dialect,
    ...(cockpitUrl === undefined ? {} : { webAppUrl: cockpitUrl }),
    boards: boards.filter(({ engines }) => engines.includes(id)).map((board) => board.id),
  }
}
