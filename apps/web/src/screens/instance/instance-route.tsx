import type { ReactNode } from "react"
import { ViewBarSlots } from "@miragon/pulse-ui"
import { PAGE_MENU } from "../../frame/drawer.js"
import type { Navigate } from "../../router/page-link.js"
import type { PageRouter } from "../../router/router.js"
import { INSTANCE_TABS, type InstanceTab } from "../../router/routes.js"
import { useScreenShown } from "../screen-shown.js"
import { IncidentResolve } from "./incident-resolve.js"
import { InstanceScreen, type InstanceEntry } from "./instance-screen.js"

/** Where an entry of the page's history keeps the tab the instance screen opened on. */
const OPENED_TAB = "pulse:tab"

/**
 * The instance screen's entry of the page's history, in the router's state of the entry
 * (`kept`, `keep`): a tab it does not know, an entry of an older build's, is none.
 */
export function instanceEntryOf(router: Pick<PageRouter, "kept" | "keep">): InstanceEntry {
  return {
    openedTab: () => {
      const kept = router.kept(OPENED_TAB)
      return INSTANCE_TABS.find((tab) => tab === kept)
    },
    keepOpenedTab: (tab) => {
      router.keep(OPENED_TAB, tab)
    },
  }
}

/**
 * An instance's own address, and an incident's under it: the page's instance screen where its
 * screens serve the engine (Camunda 7's and Camunda 8's), else the cockpit's view the page starts
 * there (`fallback`: a refused profile with its one state, an engine the server does not configure
 * the tool's refusal). It decides on the frame's one read of the engine list; while that
 * read runs the screen names the instance in its bar and reads nothing. The tab is the address's
 * (`tab`, `onTab`), else the one the screen opened on, which its entry keeps (`entry`).
 */
export function InstanceRoute({
  engine,
  instance,
  tab,
  entry,
  incident,
  navigate,
  onTab,
  fallback,
}: {
  engine: string
  instance: string
  tab?: InstanceTab
  entry: InstanceEntry
  incident?: string
  navigate: Navigate
  onTab: (tab: InstanceTab) => void
  fallback: ReactNode
}) {
  const shown = useScreenShown(engine)
  if (shown === "fallback") return fallback
  return (
    <ViewBarSlots lead={PAGE_MENU}>
      <InstanceScreen
        engine={engine}
        instance={instance}
        {...(tab === undefined ? {} : { tab })}
        entry={entry}
        {...(incident === undefined ? {} : { incident })}
        navigate={navigate}
        onTab={onTab}
        ready={shown === "screen"}
      />
    </ViewBarSlots>
  )
}

/**
 * An incident the page knows by its id alone (a drill of the cockpit to one, an old address of one):
 * the page leads on to the instance that holds its root, found through the cockpit's incident feed,
 * where the engine's dialect has the incidents section on the web (Camunda 7's), else the cockpit's
 * view, which says why it does not read the engine (a Camunda 8 engine, whose incidents the page
 * shows at their instance) or shows its one state.
 */
export function IncidentRoute({
  engine,
  incident,
  navigate,
  fallback,
}: {
  engine: string
  incident: string
  navigate: (url: string, entry?: "push" | "replace") => void
  fallback: ReactNode
}) {
  const shown = useScreenShown(engine, "incidents")
  if (shown === "fallback") return fallback
  return (
    <ViewBarSlots lead={PAGE_MENU}>
      <IncidentResolve
        engine={engine}
        incident={incident}
        navigate={navigate}
        ready={shown === "screen"}
      />
    </ViewBarSlots>
  )
}
