import { afterEach, describe, expect, it, vi } from "vitest"
import type { PanelState } from "../../src/core/protocol/index.js"
import { FILTERED_DEFINITION_VIEW } from "../../dev/webview/fixtures/definition.js"
import { findPart, mountApp, type Harness } from "./harness.js"
import {
  stopName,
  stopsShownAboveLeftOfOrOverAnEarlierStop,
  tabStopsInDocumentOrder,
} from "./tab-stops.js"

const ELEMENT_KEY_AND_TWO_CONDITIONS: PanelState = {
  status: "ready",
  refreshing: false,
  view: {
    ...FILTERED_DEFINITION_VIEW,
    filter: {
      ...FILTERED_DEFINITION_VIEW.filter,
      businessKey: "ORD-1002",
      variables: [
        { name: "amount", operator: "greaterThan", value: "100" },
        { name: "region", operator: "equals", value: "north" },
      ],
    },
  },
}

describe("the definition panel's filter bar with every part of a filter set", () => {
  let harness: Harness

  afterEach(() => {
    harness.unmount()
  })

  it.each([780, 1100])(
    "at %i px wraps what does not fit and draws no tab stop over another",
    async (width) => {
      harness = mountApp({ width })
      harness.publish(ELEMENT_KEY_AND_TWO_CONDITIONS)
      const bar = await findPart(harness.root, "filter-bar")
      const chip = await findPart(bar, "filter-chip", { kind: "element" })
      await vi.waitFor(() => {
        expect(chip.querySelector("[title]")?.getAttribute("title")).toBe("At Check credit")
      })

      const stops = tabStopsInDocumentOrder(bar)

      expect(stops.map(stopName)).toEqual([
        "With incident 2",
        "Clear element filter",
        "Search by business key",
        "Clear search",
        "Filter by variables, 2 conditions",
        "Edit condition amount > 100",
        "Remove condition amount > 100",
        'Edit condition region = "north"',
        'Remove condition region = "north"',
        "Legend",
      ])
      expect(stopsShownAboveLeftOfOrOverAnEarlierStop(stops)).toEqual([])
    },
  )
})
