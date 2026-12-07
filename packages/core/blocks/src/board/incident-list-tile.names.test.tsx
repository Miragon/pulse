// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { IncidentData, IncidentListData } from "@miragon/pulse-board"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { BoardTile } from "./board-grid.js"
import { testSlots } from "./slots.test-support.js"
import { INCIDENTS } from "./tiles.test-support.js"

// #838 (from #696): two failed jobs of one multi-instance activity in one instance are two open
// incidents of one instance at one element, and a board's incident list named both rows "Instance
// 4c1f0a2e… at Task_Ship". Where two rows would read alike, each adds its incident's short id now.

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const [FIRST] = INCIDENTS.groups[0]!.incidents!

/** The first incident's instance, failed again at its element, and an incident of another instance. */
const LIST: IncidentListData = {
  ...INCIDENTS,
  groups: [
    {
      engine: "local",
      incidents: [
        { ...FIRST!, id: "5f0ce78e-0d6a-11ef-9c1a-0242ac120002" },
        { ...FIRST!, id: "6a7b2c1d-0d6a-11ef-9c1a-0242ac120002" },
        { ...FIRST!, id: "inc-3", instanceId: "9d8c7b6a-3c1d-11ef-9a3e-0242ac120002" },
      ] satisfies IncidentData[],
    },
  ],
}

function rowNames(locale = "en"): (string | null)[] {
  const { container } = render(
    <LocaleProvider locale={locale}>
      <BoardTile tile={LIST} slots={testSlots().slots} />
    </LocaleProvider>,
  )
  return within(container)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.getAttribute("aria-label"))
}

describe("a board's incident rows read apart (#838)", () => {
  it("names two incidents of one instance at one element by their short ids; the third keeps its name", () => {
    expect(rowNames()).toEqual([
      "Instance 4c1f0a2e… at Task_Ship, incident 5f0ce78e…",
      "Instance 4c1f0a2e… at Task_Ship, incident 6a7b2c1d…",
      "Instance 9d8c7b6a… at Task_Ship",
    ])
  })

  it("in German too", () => {
    expect(rowNames("de").slice(0, 2)).toEqual([
      "Instanz 4c1f0a2e… bei Task_Ship, Incident 5f0ce78e…",
      "Instanz 4c1f0a2e… bei Task_Ship, Incident 6a7b2c1d…",
    ])
  })
})
