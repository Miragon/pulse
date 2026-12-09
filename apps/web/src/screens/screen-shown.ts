import { useEngineList, type ListedEngines } from "../engine-list.js"
import { incidentByIdOf, sectionsOf, type NavSection } from "../frame/nav-sections.js"
import type { PageScreen } from "../router/page-screen.js"

/** What the page shows at a place of its own screens: the screen, the cockpit's view, or not yet. */
export type ScreenShown = "screen" | "fallback" | "deciding"

/**
 * Where a place of the page's screens belongs: a section of the engine's navigation, or an
 * incident the page knows by its id alone (`incident`), which it finds through the cockpit's
 * incident view.
 */
export type ScreenPlace = NavSection | "incident"

/** Whether an engine of `dialect` has `place` on the web. */
function placeOf(dialect: string | undefined, place: ScreenPlace): boolean {
  return place === "incident" ? incidentByIdOf(dialect) : sectionsOf(dialect).includes(place)
}

/**
 * Whether the page's screens serve `engine` at `place`: an engine the list names whose dialect has
 * that place on the web (an engine's processes, a process and an instance: Camunda 7's and
 * Camunda 8's; an incident the page knows by its id alone, which it finds through the cockpit's
 * incident feed or, on a cluster, its start: `INCIDENT_BY_ID`), and, where the list could not be
 * read, the screen, which words a refusal itself. An engine of another dialect, a refused profile and an
 * engine the server does not configure keep the cockpit's one state or its refusal, as the frame
 * showed them before the screens: the list names each, so a screen never reads one of them.
 */
function shownFor(
  engine: string,
  place: ScreenPlace,
  list: ListedEngines | undefined,
  failed: boolean,
): ScreenShown {
  if (list === undefined) return failed ? "screen" : "deciding"
  const listed = list.engines?.find(({ id }) => id === engine)
  return listed !== undefined && placeOf(listed.dialect, place) ? "screen" : "fallback"
}

/**
 * The engine a screen of the page's shows and where it belongs on the web: an incident known by its
 * id alone among the incidents the page finds by id, the incident screen narrowed to an engine its
 * section Incidents, any other screen of one engine its processes; no engine for a screen across
 * engines.
 */
export function shownPlaceOf(screen: PageScreen | undefined): {
  readonly engine: string | undefined
  readonly place: ScreenPlace
} {
  const engine = screen !== undefined && "engine" in screen ? screen.engine : undefined
  const kind = screen?.kind
  return { engine, place: kind === "incident" || kind === "incidents" ? kind : "processes" }
}

/** The dialect the engine list names `engine` of; undefined while it reads, or for none it names. */
export function useEngineDialect(engine: string): string | undefined {
  return useEngineList().data?.engines?.find(({ id }) => id === engine)?.dialect
}

/**
 * What the page shows at a place of its own screens on `engine` (none: no screen), decided on the
 * frame's one read of the engine list, which the navigation and the cockpit share: by where the
 * place belongs (`place`, an engine's processes by default).
 */
export function useScreenShown(
  engine: string | undefined,
  place: ScreenPlace = "processes",
): ScreenShown {
  const { data, isError } = useEngineList()
  return engine === undefined ? "fallback" : shownFor(engine, place, data, isError)
}
