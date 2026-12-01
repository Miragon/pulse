// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { EngineScreenData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { ENGINE_SCREEN_FEED } from "../src/screens/engine/engine-feed.js"
import { ENGINE_VERDICT_FEED } from "../src/screens/engine/verdict-feed.js"
import { StartScreen } from "../src/screens/start/start-screen.js"

/**
 * A Camunda 8 cluster's live state on the start page (#767, slice B6): the server's verdict over
 * its processes' open incidents as exported, as a Camunda 7 engine's shows, and none where the
 * cluster lists no process to the server, which may hold none or keep them from the server's
 * client: a dash that says so, never Stable or Empty over a list it could not read.
 */

afterEach(cleanup)

const LIST = {
  engines: [
    { id: "prod-a", dialect: "c7" },
    { id: "c8-eu", dialect: "c8" },
    { id: "c8-unlisted", dialect: "c8" },
  ],
}

/** A cluster's engine screen that lists no process. */
const UNLISTED: EngineScreenData = {
  engine: "c8-unlisted",
  asOf: "2026-11-30T08:59:00.000Z",
  info: { product: "Camunda", version: "8.10.9" },
  processes: [],
  totals: { processes: 0, running: 0, withIncident: 0 },
}

const SCREENS: Readonly<Record<string, unknown>> = {
  "prod-a": { ...WORLD_SCREENS.engine, engine: "prod-a", webApp: null },
  "c8-eu": { ...WORLD_SCREENS.engine, engine: "c8-eu", webApp: null },
  "c8-unlisted": { ...UNLISTED, webApp: null },
}

const VERDICTS: Readonly<Record<string, unknown>> = {
  "prod-a": { status: "ok", outsideAnyProcess: { count: 0, atLeast: false } },
  "c8-eu": { status: "warning" },
  "c8-unlisted": { status: null },
}

function renderStart() {
  render(
    <TestViewHost
      tools={{
        engine_list_engines: LIST,
        [ENGINE_SCREEN_FEED]: ({ engine }: { engine: string }) => SCREENS[engine],
        [ENGINE_VERDICT_FEED]: ({ engine }: { engine: string }) => VERDICTS[engine],
      }}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <StartScreen navigate={() => undefined} replace={() => undefined} />
    </TestViewHost>,
  )
}

/** Each engine row's engine and its State cell's text. */
const states = () =>
  Array.from(screen.getByRole("table", { name: "Engines" }).querySelectorAll("tbody > tr"), (row) =>
    Array.from(row.querySelectorAll("td"), (cell) => cell.textContent).slice(0, 2),
  )

describe("a Camunda 8 cluster's live state on the start page", () => {
  it("shows a cluster's verdict as a Camunda 7 engine's, and says where the server could judge none", async () => {
    renderStart()
    await waitFor(() =>
      expect(states()).toEqual([
        ["prod-a", "Stable"],
        ["c8-eu", "Degraded"],
        ["c8-unlisted", "—No process to judge: none deployed, or Pulse may not read them"],
      ]),
    )
  })
})
