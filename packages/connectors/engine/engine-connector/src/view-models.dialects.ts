import type { CockpitSection, EngineDialect } from "./view-models.js"

/** Every dialect the server reads, in the profile format's order. */
export const EVERY_DIALECT: readonly EngineDialect[] = ["c7", "c8"]

/**
 * Each cockpit route's mark: the dialects whose engines it serves, beside `COCKPIT_ROUTES`
 * (`data/routes.ts`), which reads its feeds. The one source of what a route serves: the boot
 * offers a route only where a configured engine speaks one of its dialects (`engine_open_cockpit`'s
 * `view`), a call refuses an engine of another (ENGINE_DIALECT_NOT_SERVED), and the cockpit shows
 * an engine only the sections its dialect is served by. These routes of one engine read either
 * dialect (#767: Camunda 7's builders, a cluster's mappers over the shared screens' models):
 *
 * - the overview and the incidents (slice C2);
 * - the process (slice C4);
 * - the instance list (slice C3);
 * - an instance and its history (slice C5);
 * - a cause (slice C7);
 * - the jobs (slice J4 of #841).
 *
 * A board reads its engines through the engine contract, the landing none. A cluster's incident
 * opens at the instance that holds it, with the incident in focus (`incidentPlaceOf` of the
 * widgets, `START_REROUTED` for a start), so its incident view, the one route of one engine that
 * reads the Camunda 7 REST API alone, stays Camunda 7's.
 */
export const ROUTE_DIALECTS: { readonly [S in CockpitSection]: readonly EngineDialect[] } = {
  overview: EVERY_DIALECT,
  incidents: EVERY_DIALECT,
  "cluster-detail": EVERY_DIALECT,
  "process-detail": EVERY_DIALECT,
  "process-instances": EVERY_DIALECT,
  "instance-detail": EVERY_DIALECT,
  "incident-detail": ["c7"],
  jobs: EVERY_DIALECT,
  history: EVERY_DIALECT,
  board: EVERY_DIALECT,
  landing: EVERY_DIALECT,
}

/**
 * The routes `engine_open_cockpit` opens on a dialect their mark does not serve, each at another
 * route's view, which its start reads (`openedStartView` of the server): a Camunda 8 cluster's
 * incident at the instance that holds it, the incident in focus (#767 C7), which its own reads
 * name (C6's `getIncident`), as a drill that knows the instance opens it (`incidentPlaceOf`). A
 * route listed here is another's view on that dialect, so a cockpit never shows it there.
 */
export const START_REROUTED = {
  "incident-detail": ["c8"],
} as const satisfies { readonly [S in CockpitSection]?: readonly EngineDialect[] }

/** Whether `engine_open_cockpit` opens the view of `section` elsewhere on `dialect` (`START_REROUTED`). */
export function reroutedOn(section: CockpitSection, dialect: EngineDialect): boolean {
  const rerouted: { readonly [S in CockpitSection]?: readonly EngineDialect[] } = START_REROUTED
  return rerouted[section]?.includes(dialect) ?? false
}

/**
 * The dialects `engine_open_cockpit` opens the view of each route on: its mark's (`ROUTE_DIALECTS`)
 * and those it is opened elsewhere on (`START_REROUTED`). What the tool offers and which engines a
 * start view takes follow this; what a cockpit shows follows the mark alone (`routeServes`).
 */
export const START_DIALECTS: { readonly [S in CockpitSection]: readonly EngineDialect[] } =
  Object.fromEntries(
    (Object.keys(ROUTE_DIALECTS) as CockpitSection[]).map((section) => [
      section,
      EVERY_DIALECT.filter(
        (dialect) => ROUTE_DIALECTS[section].includes(dialect) || reroutedOn(section, dialect),
      ),
    ]),
  ) as unknown as { readonly [S in CockpitSection]: readonly EngineDialect[] }

/**
 * Whether the route of `section` serves an engine of `dialect`; a refused profile's dialect is
 * unread, and its routes show its refusal (`RefusedEngineGate`), as a Camunda 7 engine's would.
 */
export function routeServes(section: CockpitSection, dialect: EngineDialect | undefined): boolean {
  return ROUTE_DIALECTS[section].includes(dialect ?? "c7")
}

/**
 * Whether a view pages an instance's history on an engine of `dialect` through the model's history
 * query (`engine_query_historic_activity_instances`), which reads the Camunda 7 REST API: a Camunda
 * 8 cluster's history shows the newest steps of its path instead (`HistoryTimelineData.newestSteps`).
 */
export function pagesHistory(dialect: EngineDialect | undefined): boolean {
  return (dialect ?? "c7") === "c7"
}
