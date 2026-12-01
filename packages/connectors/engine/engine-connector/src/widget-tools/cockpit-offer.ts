import { COCKPIT_ROUTES } from "../data/routes.js"
import type { EngineRegistry } from "../lib/engine/resolve-engine.js"
import { offeredEngineIds, servedEngineIds } from "../lib/engine/served-engines.js"
import type { CockpitSection, EngineDialect } from "../view-models.js"
import { START_DIALECTS } from "../view-models.dialects.js"

/**
 * What `engine_open_cockpit` offers on a server, from the dialects it opens each route's view on
 * (`START_DIALECTS`: the routes' marks, `ROUTE_DIALECTS`, and a cluster's incident, which opens at
 * its instance) and the configured engines alone: the views, the `engine` values, where the cockpit
 * opens without `view` and the description the model reads. A route whose mark comes to serve
 * another dialect changes the offer by its mark alone: on a server of such engines its view, the
 * overview as the default once it is served, and the `engine` parameter beside the first route of
 * one engine.
 */

/** The dialects each route's view opens on, as `START_DIALECTS` holds them. */
export type RouteMarks = { readonly [S in CockpitSection]: readonly EngineDialect[] }

/** The `view` enum: the routes in their descriptor's order (`data/routes.ts`). */
export const START_VIEWS = Object.keys(COCKPIT_ROUTES) as [CockpitSection, ...CockpitSection[]]

export interface CockpitOffer {
  /** The routes a configured engine speaks a dialect of, in their descriptor's order. */
  views: CockpitSection[]
  /**
   * Where a route of one engine is served, the `engine` values: every engine of a dialect a served
   * route reads (a route of one engine refuses one its own mark does not serve); else null, and
   * the tool takes no `engine`.
   */
  engines: string[] | null
  /** Where the cockpit opens without `view`: the overview where it is served, else the landing. */
  defaultView: "overview" | "landing"
  description: string
}

/**
 * What a served route of one engine adds to the description among the served `views`, in the
 * routes' order, `camunda7` whether a Camunda 7 engine is configured: history's "ended ones" are
 * instance-detail's instances where that is served too, else its note names them itself. Without a
 * Camunda 7 engine (Camunda 8 clusters alone, #767 C5) instance-detail reads an ended instance too,
 * as a cluster keeps it, and history shows its newest activities.
 */
const ROUTE_NOTES: Partial<
  Readonly<Record<CockpitSection, (views: readonly CockpitSection[], camunda7: boolean) => string>>
> = {
  "instance-detail": (_, camunda7) =>
    camunda7
      ? "instance-detail needs a running instance"
      : "instance-detail shows a running or ended instance",
  history: (views, camunda7) => {
    if (!camunda7) return "history shows its newest activities"
    return views.includes("instance-detail")
      ? "history shows ended ones too"
      : "history shows an instance's activities, ended instances too"
  },
}

/** Where `view` opens by default, as the description says it. */
const OPENS_AT: Readonly<Record<CockpitOffer["defaultView"], string>> = {
  overview:
    "`view` picks where it opens, by default the overview: the health verdict from the open incidents, the top failure clusters and every process.",
  landing: "`view` picks where it opens:",
}

/** The app routes, which every server serves: a board and the landing, neither takes `engine`. */
function appRoutesNote(defaultView: CockpitOffer["defaultView"], engineRoutes: boolean): string {
  const landing = defaultView === "landing" ? "landing (the default)" : "landing"
  const withoutEngine = engineRoutes ? ", both without `engine`" : ""
  return `board shows a board across the engines it names, ${landing} the engines and boards to pick from${withoutEngine}`
}

/** The description of the served `views`: what the cockpit shows, where it opens, what each needs. */
function descriptionOf(
  views: readonly CockpitSection[],
  engineRoutes: boolean,
  defaultView: CockpitOffer["defaultView"],
  camunda7: boolean,
): string {
  const cockpit = engineRoutes ? "the operations cockpit on one engine" : "the operations cockpit"
  const notes = [
    ...views.flatMap((view) => ROUTE_NOTES[view]?.(views, camunda7) ?? []),
    appRoutesNote(defaultView, engineRoutes),
  ]
  return `Show the user ${cockpit}; they navigate it without further tool calls. ${OPENS_AT[defaultView]} ${notes.join("; ")}. You get that view's facts as compact JSON.`
}

/** The offer of `engine_open_cockpit` over `registry`, by the routes' marks (`marks`). */
export function cockpitOffer(
  registry: EngineRegistry,
  marks: RouteMarks = START_DIALECTS,
): CockpitOffer {
  const views = START_VIEWS.filter(
    (view) => servedEngineIds(registry, { dialects: marks[view] }).length > 0,
  )
  const engineRoutes = views.some((view) => COCKPIT_ROUTES[view].scope === "engine")
  const dialects = [...new Set(views.flatMap((view) => marks[view]))]
  const defaultView = views.includes("overview") ? "overview" : "landing"
  const camunda7 = servedEngineIds(registry, { dialects: ["c7"] }).length > 0
  return {
    views,
    engines: engineRoutes ? offeredEngineIds(registry, { dialects }) : null,
    defaultView,
    description: descriptionOf(views, engineRoutes, defaultView, camunda7),
  }
}
