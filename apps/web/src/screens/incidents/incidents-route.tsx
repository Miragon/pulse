import { useMemo } from "react"
import { ViewBarSlots } from "@miragon/pulse-ui"
import { PAGE_MENU } from "../../frame/drawer.js"
import { incidentsUrlOf, type IncidentsFilter } from "../../router/incidents-address.js"
import type { PageRouter } from "../../router/router.js"
import { IncidentsScreen, type IncidentsMoves } from "./incidents-screen.js"

/**
 * The incident screen's address over every engine, `/app/incidents`: the page's menu first in its
 * bar as the frame hands a view its chrome. Its filter rides in the address (D10's point 6 as
 * amended for #671): a cause, a process alone and a way on are subjects, a new entry of the page's
 * history with the focus on the new heading (the router's `navigate`); a process picked in the
 * filter bar is a new entry too, the focus kept at the select (`refine` with `push`, WCAG 3.2.2);
 * a type, a chip, Show older, the search and Clear filters name the entry anew (`refine`). A row
 * keeps the scope it was clicked in: a cause opened here stays at `/app/incidents`.
 */
export function IncidentsRoute({
  filter,
  router,
}: {
  readonly filter: IncidentsFilter
  readonly router: PageRouter
}) {
  const moves = useMemo<IncidentsMoves>(
    () => ({
      refine: (next) => {
        router.refine(incidentsUrlOf(next))
      },
      pick: (next) => {
        router.refine(incidentsUrlOf(next), "push")
      },
      open: (next) => {
        router.navigate(incidentsUrlOf(next))
      },
    }),
    [router],
  )
  return (
    <ViewBarSlots lead={PAGE_MENU}>
      <IncidentsScreen filter={filter} navigate={router.navigate} moves={moves} />
    </ViewBarSlots>
  )
}
