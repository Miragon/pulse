import { edgeView } from "../lib/engine/floor.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"
import type { AppSection, CockpitStart, CockpitView } from "../view-models.js"
import { DEFAULT_VERDICT_THRESHOLDS, type VerdictThresholds } from "@miragon/pulse-c7-core"
import type { NamedReadContext, ReadContext } from "./feeds.js"
import { type CallFacts, COCKPIT_ROUTES, type EngineSection, type Facts } from "./routes.js"
import { openedStartView } from "./start-reroute.js"

/** A start view of one engine's routes. */
export type EngineView = Extract<CockpitView, { section: EngineSection }>

/** A start view of an app route: a board, which names its engines itself, or the landing. */
export type AppView = Extract<CockpitView, { section: AppSection }>

/** Whether `view` is an app route's (`CockpitRoute.scope`): its start resolves no engine. */
export function isAppView(view: CockpitView): view is AppView {
  return COCKPIT_ROUTES[view.section].scope === "app"
}

type EngineStart = (
  view: CockpitView,
  engine: RuntimeEngine,
  ctx: ReadContext,
) => Promise<CockpitStart["data"]>

type AppStart = (view: CockpitView, ctx: NamedReadContext) => Promise<CockpitStart["data"]>

/**
 * The start view with its data: a failed primary read fails the call, never a view of zeros. An
 * engine route reads the engine the call resolved, of any dialect (`resolveRuntimeEngine`), at the
 * view it opens at there (`openedStartView`: a Camunda 8 cluster's incident at its instance, #767
 * C7), all of it as one view (`edgeView`), so the call reads through one runtime; an app route the
 * engines it names (`named`).
 */
export function buildCockpitStart(
  view: EngineView,
  engine: RuntimeEngine,
  healthThresholds: VerdictThresholds,
): Promise<CockpitStart>
export function buildCockpitStart(view: AppView, named: NamedReadContext): Promise<CockpitStart>
export async function buildCockpitStart(
  view: CockpitView,
  source: RuntimeEngine | NamedReadContext,
  healthThresholds: VerdictThresholds = DEFAULT_VERDICT_THRESHOLDS,
): Promise<CockpitStart> {
  // The record is total over the sections, so the view's own route takes the view.
  if (COCKPIT_ROUTES[view.section].scope === "app") {
    const start = COCKPIT_ROUTES[view.section].start as AppStart
    return { view, data: await start(view, source as NamedReadContext) } as CockpitStart
  }
  const engine = source as RuntimeEngine
  return edgeView(async () => {
    const opened = await openedStartView(view, engine)
    const start = COCKPIT_ROUTES[opened.section].start as EngineStart
    return { view: opened, data: await start(opened, engine, { healthThresholds }) } as CockpitStart
  })
}

/** The start view's facts for the model (`CockpitRoute.facts`), with what the call names. */
export function cockpitFacts({ view, data }: CockpitStart, call: CallFacts): Facts {
  const facts = COCKPIT_ROUTES[view.section].facts as (
    view: CockpitView,
    data: CockpitStart["data"],
    call: CallFacts,
  ) => Facts
  return facts(view, data, call)
}
