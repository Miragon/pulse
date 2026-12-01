// @vitest-environment happy-dom
import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { ViewComponent } from "@miragon/pulse-widget-shell/widgets"
import { engineViews } from "@miragon/pulse-engine-connector/widgets"
import { COCKPIT_VIEW } from "../src/router/routes.js"
import { callsOf, engineList, start, stopPage } from "./page.test-support.js"

/**
 * The incidents page of a Camunda 8 cluster that lists no process to the server (#767, slice C2):
 * none deployed, or a client without read rights, which gets empty lists, not an error. The page
 * embeds the cockpit's incidents (src/frame/nav-sections.ts), which the server answers without a
 * count (the engine connector's cluster-incidents.ts): the page says why it counts none, in
 * English and German, never "0 open" nor "no open incidents".
 */

afterEach(stopPage)

const ENGINE = { id: "c8", environment: "default", dialect: "c8" }

/** The incidents feed's answer for such a cluster: every count null, no card. */
const UNJUDGED = {
  totalCount: null,
  processCount: null,
  affectedActivityCount: null,
  latestIncident: null,
  processes: [],
  filters: {},
  fetchedAt: "2026-11-30T12:00:00Z",
  engineVendor: "Camunda 8",
  engineId: ENGINE.id,
}

const result = (structuredContent: unknown) =>
  Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })

/** The server of the one cluster: its engine list, the cockpit's start on its incidents, the feed. */
function server() {
  return {
    call: ({ name }: { name: string }) => {
      switch (name) {
        case "engine_list_engines":
          return Response.json(engineList({ engines: [ENGINE], defaultEngineId: ENGINE.id }))
        case COCKPIT_VIEW:
          return result({
            engineId: ENGINE.id,
            engines: [ENGINE],
            start: { view: { section: "incidents" }, data: UNJUDGED },
          })
        case "engine_incidents_data":
          return result(UNJUDGED)
        default:
          return undefined
      }
    },
  }
}

const VIEWS = { views: { [COCKPIT_VIEW]: engineViews[COCKPIT_VIEW] as ViewComponent } }

describe("the incidents page of a cluster that lists no process", { timeout: 15_000 }, () => {
  it.each([
    [
      "en",
      "No process to count: none deployed, or Pulse may not read them",
      "No incidents to show: no process is deployed, or Pulse may not read the processes.",
    ],
    [
      "de",
      "Kein Prozess zu zählen: keiner bereitgestellt, oder Pulse darf sie nicht lesen",
      "Keine Incidents zu zeigen: kein Prozess bereitgestellt, oder Pulse darf die Prozesse nicht lesen.",
    ],
  ])("says why it counts none, never 0 (%s)", async (locale, bar, list) => {
    document.documentElement.lang = locale
    const env = await start("/app/engines/c8/incidents", server(), VIEWS)
    expect(await screen.findByRole("heading", { level: 1, name: "c8 · Incidents" })).toBeTruthy()
    expect(await screen.findByText(bar)).toBeTruthy()
    expect(await screen.findByText(list)).toBeTruthy()
    expect(screen.queryByText(/\b0 (open|offen)\b/)).toBeNull()
    expect(screen.queryByText(/No open incidents|Keine offenen Incidents/)).toBeNull()
    expect(callsOf(env.fetch, COCKPIT_VIEW)).toEqual([
      expect.objectContaining({ view: "incidents", engine: "c8" }),
    ])
  })
})
