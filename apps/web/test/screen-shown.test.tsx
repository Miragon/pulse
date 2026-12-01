// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { type ScreenPlace, useScreenShown } from "../src/screens/screen-shown.js"

/**
 * What the page shows at a place of its own screens, per engine and place (#767, slice C2): a
 * Camunda 8 engine has its processes and its incidents on the web, the cockpit's incidents route
 * reading a cluster, yet an incident the page knows by its id alone stays Camunda 7's, since only
 * the cockpit's incident view finds it (`INCIDENT_BY_ID`), so a cluster's falls back to the
 * cockpit's view, which says why; the jobs stay Camunda 7's.
 */

afterEach(cleanup)

const LIST = {
  engines: [
    { id: "prod", environment: "default", dialect: "c7" },
    { id: "orders", environment: "default", dialect: "c8" },
  ],
}

function Shown({ engine, place }: { engine: string; place: ScreenPlace }) {
  return <output>{useScreenShown(engine, place)}</output>
}

async function shownAt(engine: string, place: ScreenPlace) {
  render(
    <TestViewHost client={createTestQueryClient()} tools={{ engine_list_engines: LIST }}>
      <Shown engine={engine} place={place} />
    </TestViewHost>,
  )
  const decided = await screen.findByText(/^(screen|fallback)$/)
  return decided.textContent
}

describe("the page's screens per engine and place", () => {
  it.each([
    ["prod", "processes", "screen"],
    ["prod", "incidents", "screen"],
    ["prod", "jobs", "screen"],
    ["prod", "incident", "screen"],
    ["orders", "processes", "screen"],
    ["orders", "incidents", "screen"],
    ["orders", "jobs", "fallback"],
    ["orders", "incident", "fallback"],
    ["nowhere", "processes", "fallback"],
  ] as const)("%s at %s: %s", async (engine, place, shown) => {
    expect(await shownAt(engine, place)).toBe(shown)
  })
})
