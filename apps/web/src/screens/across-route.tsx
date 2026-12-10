import type { ReactNode } from "react"
import type { OwnScreen } from "../router/own-addresses.js"
import type { PageScreen } from "../router/routes.js"
import type { PageRouter } from "../router/router.js"
import { IncidentsRoute } from "./incidents/incidents-route.js"
import { SearchRoute } from "./search/search-route.js"

/**
 * Whether `screen` is a screen of the page's own across engines (the search, the incident screen
 * over every engine), which fills the window's height from 64rem on whatever an engine serves; the
 * incident screen narrowed to one engine fills it where the page shows it for that engine.
 */
export const isAcross = (screen: PageScreen | undefined): boolean =>
  screen?.kind === "search" || (screen?.kind === "incidents" && screen.engine === undefined)

/**
 * A screen of the page's own that no engine's view decides alone: the search for an instance across
 * engines (what it searches the address's), or the open root incidents by process and cause, of
 * every engine or narrowed to one (the address's engine and filter), the cockpit's view the page
 * starts there its fallback for an engine the screen does not serve (`fallback`).
 */
export function AcrossRoute({
  screen,
  router,
  fallback,
}: {
  readonly screen: OwnScreen
  readonly router: PageRouter
  readonly fallback: ReactNode
}) {
  return screen.kind === "search" ? (
    <SearchRoute text={screen.text} router={router} />
  ) : (
    <IncidentsRoute
      {...(screen.engine === undefined ? {} : { engine: screen.engine })}
      filter={screen.filter}
      router={router}
      fallback={fallback}
    />
  )
}
