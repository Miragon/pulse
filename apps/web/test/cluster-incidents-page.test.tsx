// @vitest-environment happy-dom
import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import type { CauseListData } from "@miragon/pulse-screens"
import { COCKPIT_VIEW } from "../src/router/routes.js"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import { callsOf, engineList, start, stopPage } from "./page.test-support.js"
import { list } from "./incidents.test-support.js"

/**
 * The incidents page of a Camunda 8 cluster that lists no process to the server (#767, slice C2):
 * none deployed, or a client without read rights, which gets empty lists, not an error. Since
 * #671 S7b the page shows the incident screen narrowed to the cluster there, whose cause list's
 * feed answers without a count (`unread: ["noProcessListed"]`, the engine connector's
 * cause-list-data.ts): the page says why it counts none, in English and German, never "0 open" nor
 * "no open incidents", and starts no cockpit.
 */

afterEach(stopPage)

const ENGINE = { id: "c8", environment: "default", dialect: "c8" }

/** The cause list's answer for such a cluster: no count, no process, no cause. */
const UNJUDGED: CauseListData = {
  ...list(ENGINE.id, [], []),
  totals: null,
  processes: null,
  groups: null,
  types: null,
  unread: ["noProcessListed"],
}

const result = (structuredContent: unknown) =>
  Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })

/** The server of the one cluster: its engine list and its cause list. */
function server() {
  return {
    call: ({ name }: { name: string }) => {
      switch (name) {
        case "engine_list_engines":
          return Response.json(engineList({ engines: [ENGINE], defaultEngineId: ENGINE.id }))
        case CAUSES_FEED:
          return result(UNJUDGED)
        default:
          return undefined
      }
    },
  }
}

describe("the incidents page of a cluster that lists no process", { timeout: 15_000 }, () => {
  it.each([
    ["en", "Pulse sees no process on c8, so the engine's incidents are unknown."],
    ["de", "Pulse sieht auf c8 keinen Prozess, darum sind die Incidents der Engine unbekannt."],
  ])("says why it counts none, never 0 (%s)", async (locale, unknown) => {
    document.documentElement.lang = locale
    const env = await start("/app/engines/c8/incidents", server())
    expect(await screen.findByRole("heading", { level: 1, name: "c8 · Incidents" })).toBeTruthy()
    expect(await screen.findByText(unknown)).toBeTruthy()
    expect(screen.queryByText(/\b0 (open|offen)\b/)).toBeNull()
    expect(screen.queryByText(/No open incidents|Keine offenen Incidents/)).toBeNull()
    expect(callsOf(env.fetch, CAUSES_FEED)).toEqual([{ engine: "c8" }])
    expect(callsOf(env.fetch, COCKPIT_VIEW)).toEqual([])
  })
})
