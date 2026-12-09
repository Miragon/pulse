import { PAGES } from "../pages.js"
import { ALL_INCIDENTS_PLACE, incidentsFilterOf, incidentsUrlOf } from "./incidents-address.js"
import type { PageScreen } from "./page-screen.js"
import { SEARCH_VIEW, searchedIn, searchUrlOf } from "./search-address.js"

/** A place of the cockpit, as routes.ts's `Place` names it. */
type Place = Readonly<Record<string, unknown>>

/** A screen of the page's alone, at an address no view of the cockpit has: across engines. */
export type OwnScreen = Extract<PageScreen, { readonly kind: "search" | "incidents" }>

/** What an address of the page's own names: its place, which the frame marks, and its screen. */
export interface OwnPlace {
  readonly place: Place
  readonly screen: OwnScreen
}

/**
 * The addresses of the page's own screens across engines, by their path, each reading its query:
 * the search (`/app/search?q=…`, what it searches trimmed, its place the text the navigation's
 * field shows) and the incident screen over every engine (`/app/incidents`, its filter). routes.ts
 * reads them before the cockpit's addresses, and writes each back through `ownUrlOf`.
 */
export const OWN_ADDRESSES: ReadonlyMap<string, (search: string) => OwnPlace> = new Map([
  [
    PAGES.search,
    (search: string): OwnPlace => {
      const text = searchedIn(search)
      return { place: { view: SEARCH_VIEW, q: text }, screen: { kind: "search", text } }
    },
  ],
  [
    PAGES.allIncidents,
    (search: string): OwnPlace => ({
      place: ALL_INCIDENTS_PLACE,
      screen: { kind: "incidents", filter: incidentsFilterOf(search) },
    }),
  ],
])

/** The address of a screen of the page's own: the search's, or the incident screen's. */
export function ownUrlOf(screen: OwnScreen): string {
  return screen.kind === "search" ? searchUrlOf(screen.text) : incidentsUrlOf(screen.filter)
}
