import { useMemo, type ReactNode } from "react"
import { ViewBarSlots } from "@miragon/pulse-ui"
import { PAGE_MENU } from "../../frame/drawer.js"
import { incidentsUrlOf, type IncidentsFilter } from "../../router/incidents-address.js"
import type { PageRouter } from "../../router/router.js"
import { useScreenShown } from "../screen-shown.js"
import { IncidentsScreen, type IncidentsMoves } from "./incidents-screen.js"

/**
 * The incident screen's addresses: over every engine at `/app/incidents`, narrowed to `engine` at
 * the engine's own incidents (#671 S7b), the page's menu first in its bar as the frame hands a view
 * its chrome. Its filter rides in the address (D10's point 6 as amended for #671): a cause, a
 * process alone and a way on are subjects, a new entry of the page's history with the focus on the
 * new heading (the router's `navigate`); an engine or a process picked in the filter bar is a new
 * entry too, the focus kept at the select (`refine` with `push`, WCAG 3.2.2), the engine moving the
 * address between `/app/incidents` and the engine's; a type, a chip, Show older, the search and
 * Clear filters name the entry anew (`refine`). A row keeps the scope it was clicked in: a cause
 * opened across engines stays at `/app/incidents`, one opened on an engine at the engine's. Narrowed
 * to an engine the page's screens do not serve (a refused profile, one the server does not
 * configure), decided on the frame's one read of the engine list, the cockpit's view the page
 * starts there (`fallback`), which says its one state.
 */
export function IncidentsRoute({
  engine,
  filter,
  router,
  fallback,
}: {
  readonly engine?: string
  readonly filter: IncidentsFilter
  readonly router: PageRouter
  readonly fallback: ReactNode
}) {
  const shown = useScreenShown(engine, "incidents")
  const moves = useMemo<IncidentsMoves>(
    () => ({
      refine: (next) => {
        router.refine(incidentsUrlOf(next, engine))
      },
      pick: (next) => {
        router.refine(incidentsUrlOf(next, engine), "push")
      },
      scope: (next, scope) => {
        router.refine(incidentsUrlOf(next, scope), "push")
      },
      open: (next) => {
        router.navigate(incidentsUrlOf(next, engine))
      },
    }),
    [router, engine],
  )
  if (engine !== undefined && shown === "fallback") return fallback
  return (
    <ViewBarSlots lead={PAGE_MENU}>
      <IncidentsScreen
        {...(engine === undefined ? {} : { engine })}
        filter={filter}
        navigate={router.navigate}
        moves={moves}
      />
    </ViewBarSlots>
  )
}
