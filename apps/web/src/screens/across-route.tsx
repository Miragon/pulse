import type { OwnScreen } from "../router/own-addresses.js"
import type { PageScreen } from "../router/routes.js"
import type { PageRouter } from "../router/router.js"
import { IncidentsRoute } from "./incidents/incidents-route.js"
import { SearchRoute } from "./search/search-route.js"

/**
 * Whether `screen` is a screen of the page's own across engines (the search, the incident screen),
 * which fills the window's height from 64rem on whatever an engine serves.
 */
export const isAcross = (screen: PageScreen | undefined): screen is OwnScreen =>
  screen?.kind === "search" || screen?.kind === "incidents"

/**
 * A screen of the page's own across engines, at an address no view of the cockpit has: the search
 * for an instance (what it searches the address's), or the open root incidents of every engine by
 * process and cause (the address's filter).
 */
export function AcrossRoute({
  screen,
  router,
}: {
  readonly screen: OwnScreen
  readonly router: PageRouter
}) {
  return screen.kind === "search" ? (
    <SearchRoute text={screen.text} router={router} />
  ) : (
    <IncidentsRoute filter={screen.filter} router={router} />
  )
}
