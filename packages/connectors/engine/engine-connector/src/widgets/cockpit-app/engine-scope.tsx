import { ViewBarSlots } from "@miragon/pulse-ui"
import {
  HostModelContext,
  useHostDisplayMode,
  useStartPage,
  ViewErrorBoundary,
  WidgetShell,
} from "@miragon/pulse-widget-shell/widgets"
import type { CockpitAppData, CockpitView, EngineDialect } from "../../view-models.js"
import { groupEnginesByEnvironment } from "../../lib/shared/environments.js"
import { NavProvider } from "../navigation.js"
import { viewKey } from "../nav-core.js"
import { useClusterCancelRuns, useRetryRuns } from "../lib/engine-action.js"
import { useHandOff, type ViewContext } from "../lib/hand-off.js"
import { boardsOnlyEngineContext, cockpitContext, refusedEngineContext } from "./model-context.js"
import { startSeed } from "./cockpit-state.js"
import { EngineBars } from "./engine-bars.js"
import {
  CockpitRefreshButton,
  CockpitRefreshProvider,
  CockpitRefreshRegion,
} from "./refresh-button.js"
import { CockpitRoute } from "./routes.js"
import { RefusedEngineGate } from "./refused-engine.js"
import { BoardsOnlyEngineGate } from "./boards-only-engine.js"
import { type BoardsOnlyEngine, boardsOnlyAt } from "./boards-only.js"
import type { Cockpit } from "./use-cockpit.js"

/**
 * What the model hears of an open engine: its refused profile, a view whose route does not read
 * its dialect, or the view on screen, of a cluster as read-only or as one that takes the retry.
 */
function engineContextOf(
  engine: { id: string; dialect?: EngineDialect | undefined; writable: boolean; cancels: boolean },
  current: CockpitView,
  refused: boolean,
  boardsOnly: BoardsOnlyEngine | null,
): ViewContext {
  if (refused) return refusedEngineContext(engine.id)
  if (boardsOnly) return boardsOnlyEngineContext(engine.id, boardsOnly)
  return cockpitContext(engine.id, current, engine.dialect, engine)
}

interface EngineScopeProps {
  cockpit: Cockpit
  engineId: string
  data: CockpitAppData | null
  chrome: boolean
}

/**
 * The open engine's route under its bars. Every view is a route of self-fetching widgets. The
 * NavProvider is the client-side navigation seam: widgets call `useNav()`, which resolves to this
 * in-app router instead of a chat follow-up. The head names the engine, so the views leave it out
 * of their own meta line. A crashing view never takes the cockpit down, a refused engine shows
 * once, and so does a route whose mark does not serve the engine's dialect (`boardsOnlyAt`), its
 * one state under the engine's bars. The view frame's main holds the cockpit, so the route renders
 * no main of its own. The region is busy while the head's Refresh reads its feeds again. Each
 * route learns the engine's dialect (`dialectOf`), which decides where its rows open.
 */
function EngineRouteRegion({
  cockpit,
  engineId,
  data,
  chrome,
  current,
  boardsOnly,
}: EngineScopeProps & { current: CockpitView; boardsOnly: BoardsOnlyEngine | null }) {
  // On a page with chrome a gated route has a bar of its own, whose title is the h1.
  const stateTitle = chrome ? "h2" : "h1"
  const dialectOf = (id: string) => cockpit.engines.find((engine) => engine.id === id)?.dialect
  return (
    <CockpitRefreshRegion>
      {/* On a page with chrome the head's Refresh is the first action of the route's bar. */}
      <ViewBarSlots actions={chrome ? <CockpitRefreshButton bar /> : undefined}>
        <NavProvider value={cockpit.dispatch}>
          <ViewErrorBoundary resetKey={viewKey(current)}>
            <RefusedEngineGate refusal={cockpit.refusal} titleAs={stateTitle}>
              <BoardsOnlyEngineGate
                engineId={engineId}
                boardsOnly={boardsOnly}
                boards={cockpit.boards}
                onOpenBoard={cockpit.moves.openBoard}
                titleAs={stateTitle}
              >
                <CockpitRoute
                  view={current}
                  engine={engineId}
                  seed={startSeed(data, cockpit.state)}
                  dialectOf={dialectOf}
                />
              </BoardsOnlyEngineGate>
            </RefusedEngineGate>
          </ViewErrorBoundary>
        </NavProvider>
      </ViewBarSlots>
    </CockpitRefreshRegion>
  )
}

/** An engine's scope: its bars, what the model hears of it, and its route. */
export function EngineScope(props: EngineScopeProps) {
  const { cockpit, engineId, chrome } = props
  const { engines, state, refusal } = cockpit
  const { context } = useHandOff()
  const inline = useHostDisplayMode() === "inline"
  // A page whose bar leads to its start page: the chooser's crumb is the bar's product there.
  const page = useStartPage() !== undefined
  const current = state.stack[state.stack.length - 1]
  const engine = engines.find(({ id }) => id === engineId)
  // The gate goes per section: the route renders where its mark serves the engine's dialect.
  const boardsOnly = boardsOnlyAt(engine, current.section)
  const writable = useRetryRuns(engineId, engine?.dialect)
  const cancels = useClusterCancelRuns(engineId, engine?.dialect)
  return (
    <CockpitRefreshProvider>
      {/* Flush: each route is a view of its own, its bar from edge to edge, its content in
          the gutter (WidgetShell). */}
      <WidgetShell
        flush
        header={
          <EngineBars
            engineId={engineId}
            engines={engines}
            engineGroups={groupEnginesByEnvironment(engines)}
            chooser={cockpit.chooser}
            refused={refusal !== null}
            state={state}
            inline={inline}
            page={page}
            chrome={chrome}
            onOpenFleet={cockpit.moves.openFleet}
            dispatch={cockpit.dispatch}
          />
        }
      >
        <HostModelContext
          content={context(
            engineContextOf(
              { id: engineId, dialect: engine?.dialect, writable, cancels },
              current,
              refusal !== null,
              boardsOnly,
            ),
          )}
        >
          {null}
        </HostModelContext>
        <EngineRouteRegion {...props} current={current} boardsOnly={boardsOnly} />
      </WidgetShell>
    </CockpitRefreshProvider>
  )
}
