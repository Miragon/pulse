import { useDiagramDecorations } from "@miragon/pulse-blocks"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { useToolQuery } from "@miragon/pulse-widget-shell/widgets"
import { incidentsUrlOf } from "../../router/incidents-address.js"
import {
  ENGINE_SCREEN_FEED,
  engineScreenKey,
  type EngineScreenFeed,
} from "../engine/engine-feed.js"
import { READ_AGAIN_AFTER_MS, useReadOnReturn } from "../read-on-return.js"

/**
 * What the bar's way needs of the process screen: the process, its tenant, its versions and the
 * counts on the elements of the version shown.
 */
type ShownProcess = Pick<ProcessScreenData, "bpmnProcessId" | "tenantId" | "versions" | "badges">

/** No counts before the screen reads, and no call target: the decorations' stable inputs. */
const NO_BADGES: ProcessScreenData["badges"] = []
const NO_CALLS: ProcessScreenData["calls"] = []

/**
 * Whether the version shown holds an open root incident of its own: an element its diagram outlines
 * for one (the blocks' one rule of the screens, so an undivided row's incidents together count only
 * where it knows one of its own).
 */
function useShowsIncident(shown: ShownProcess | undefined): boolean {
  const drawn = useDiagramDecorations({ badges: shown?.badges ?? NO_BADGES, calls: NO_CALLS })
  return drawn.some(({ incident }) => incident)
}

/**
 * Whether a version of the process holds an instance with incident: only then may it hold an open
 * root incident, since the instance a root incident stops is one with incident on either dialect;
 * a caller waiting for a called instance's incident is one too, so it says "maybe", never "yes".
 */
const mayHoldIncidents = (shown: ShownProcess | undefined): shown is ShownProcess =>
  shown?.versions.some(({ withIncident }) => withIncident > 0) === true

/** The engine screen's row of the process: its key in its tenant, none for the key without one. */
const rowOf = (screen: EngineScreenFeed | undefined, shown: ShownProcess) =>
  screen?.processes.find(
    (row) => row.bpmnProcessId === shown.bpmnProcessId && row.tenantId === shown.tenantId,
  )

/** The incident screen of the process on `engine`: its key, its tenant where it has one. */
const incidentsOf = (engine: string, { bpmnProcessId, tenantId }: ShownProcess): string =>
  incidentsUrlOf({ bpmnProcessId, ...(tenantId === undefined ? {} : { tenantId }) }, engine)

/**
 * The process screen's way to the open root incidents of its process (#671 S8, the design's 2.2):
 * the incident screen narrowed to the engine and the process in its tenant (every tenant of the key
 * for the process without one, as the screen's address reads it), offered where the process holds
 * an open root incident. The version shown says so itself where its diagram outlines an element for
 * one, and nothing more is read. Else the engine screen's count of the process over every version
 * decides (its column Incidents, the head the incident screen shows of it, a lower bound counting
 * too), read under the engine screen's cache key (the read the engine's screen and the start page
 * share), fresh for 60 s, again on the reader's return and with the screen's Refresh, and only where
 * a version holds an instance with incident: without one the process holds no open root incident
 * and nothing is read. None while it reads, where it failed or names no such process, and where the
 * count is 0: never a disabled way.
 */
export function useProcessIncidents(engine: string, shown: ShownProcess | undefined) {
  const showsIncident = useShowsIncident(shown)
  const maybe = !showsIncident && mayHoldIncidents(shown)
  const query = useToolQuery<EngineScreenFeed>(
    engineScreenKey(engine),
    ENGINE_SCREEN_FEED,
    { engine },
    { staleTime: READ_AGAIN_AFTER_MS, enabled: maybe },
  )
  useReadOnReturn(query, maybe)
  const counted = maybe && (rowOf(query.data, shown)?.incidents ?? 0) > 0
  return {
    href:
      shown !== undefined && (showsIncident || counted) ? incidentsOf(engine, shown) : undefined,
    refetch: () => {
      if (maybe) void query.refetch()
    },
  }
}
