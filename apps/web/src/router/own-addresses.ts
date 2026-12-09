import { PAGES } from "../pages.js"
import {
  ALL_INCIDENTS_PLACE,
  engineIncidentsOf,
  type IncidentsFilter,
  incidentsFilterOf,
  incidentsUrlOf,
  oldCauseFilterOf,
} from "./incidents-address.js"
import type { PageScreen } from "./page-screen.js"
import { isSegment, paramsOn } from "./paths.js"
import { SEARCH_VIEW, searchedIn, searchUrlOf } from "./search-address.js"

/** A place of the cockpit, as routes.ts's `Place` names it. */
type Place = Readonly<Record<string, unknown>>

/** The parts of the page's URL an address of the page's own is read from. */
interface Location {
  readonly pathname: string
  readonly search: string
}

/**
 * A screen of the page's own that no engine's view decides alone: the search across engines and the
 * incident screen, across engines or narrowed to one.
 */
export type OwnScreen = Extract<PageScreen, { readonly kind: "search" | "incidents" }>

/**
 * What an address of the page's own names: its place, which the frame marks, its screen, and the
 * arguments the cockpit starts at where the page shows its view instead (`start`): the landing
 * across engines, which the page never shows there; an engine's incidents narrowed to one, whose
 * cockpit says a refused profile's one state.
 */
export interface OwnPlace {
  readonly place: Place
  readonly screen: OwnScreen
  readonly start: Place
}

/** The cockpit's landing, where an address across engines starts it. */
const LANDING: Place = { view: "landing" }

/**
 * The addresses of the page's own screens across engines, by their path, each reading its query:
 * the search (`/app/search?q=…`, what it searches trimmed, its place the text the navigation's
 * field shows) and the incident screen over every engine (`/app/incidents`, its filter).
 */
const ACROSS: ReadonlyMap<string, (search: string) => OwnPlace> = new Map([
  [
    PAGES.search,
    (search: string): OwnPlace => {
      const text = searchedIn(search)
      return {
        place: { view: SEARCH_VIEW, q: text },
        screen: { kind: "search", text },
        start: LANDING,
      }
    },
  ],
  [
    PAGES.allIncidents,
    (search: string): OwnPlace => ({
      place: ALL_INCIDENTS_PLACE,
      screen: { kind: "incidents", filter: incidentsFilterOf(search) },
      start: LANDING,
    }),
  ],
])

/**
 * The incident screen narrowed to `engine` by `filter` (#671 S7b): at the place of the engine's
 * section Incidents whatever it is narrowed to, which the navigation marks; the cockpit's incidents
 * of the engine its start where the page shows the cockpit instead (a refused profile).
 */
function engineIncidentsPlace(engine: string, filter: IncidentsFilter): OwnPlace {
  const place = { view: "incidents", engine }
  return { place, screen: { kind: "incidents", engine, filter }, start: place }
}

/**
 * The paths of an engine's incidents, each reading its filter from its query: the screen's own
 * address, and the old one of a cause (`incidents/cause?activity=…&type=…&signature=…`), read as
 * the screen's place and replaced by its address in its entry (2.12; until S10).
 */
const OF_ENGINE: readonly (readonly [string, (search: string) => IncidentsFilter])[] = [
  [PAGES.incidents, incidentsFilterOf],
  [PAGES.cause, oldCauseFilterOf],
]

/**
 * The incident screen of an engine an address names: its own path or a cause's old one, where the
 * engine can be a segment; the cockpit's query (`/app/cockpit?view=incidents|cluster-detail…`, the
 * address of every view before the page's own) where it names exactly a place the screen shows
 * (`engineIncidentsOf`), every other argument left to the cockpit, which refuses it and says why.
 */
function engineIncidentsAt({ pathname, search }: Location): OwnPlace | undefined {
  for (const [page, filterOf] of OF_ENGINE) {
    const engine = paramsOn(page, pathname)?.engine
    if (isSegment(engine)) return engineIncidentsPlace(engine, filterOf(search))
  }
  if (pathname !== PAGES.cockpit) return undefined
  const shown = engineIncidentsOf(Object.fromEntries(new URLSearchParams(search)))
  return shown === undefined ? undefined : engineIncidentsPlace(shown.engine, shown.filter)
}

/**
 * The page's own screen an address names (routes.ts reads it before the cockpit's addresses, and
 * writes each back through `ownUrlOf`): the search and the incident screen across engines at their
 * paths, else an engine's incidents (`engineIncidentsAt`); none for any other address.
 */
export function ownPlaceAt(location: Location): OwnPlace | undefined {
  const across = ACROSS.get(location.pathname)
  return across === undefined ? engineIncidentsAt(location) : across(location.search)
}

/**
 * The address of a screen of the page's own: the search's, or the incident screen's, across engines
 * or narrowed to its engine.
 */
export function ownUrlOf(screen: OwnScreen): string {
  return screen.kind === "search"
    ? searchUrlOf(screen.text)
    : incidentsUrlOf(screen.filter, screen.engine)
}
