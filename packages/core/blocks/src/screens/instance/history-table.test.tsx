// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { PathRowData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { HistoryTable } from "./history-table.js"
import { SURFACES } from "./instance-slots.test-support.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const NAMES: Readonly<Record<string, string>> = {
  Event_DispatchRequested: "Dispatch requested",
  Activity_PrintShippingLabel: "Print shipping label",
}
const nameOf = (elementId: string) => NAMES[elementId] ?? elementId

const CANCELLED: PathRowData = {
  elementId: "Activity_Old",
  elementName: "Old step",
  startedAt: "2026-10-21T07:00:00.000Z",
  endedAt: "2026-10-21T07:01:02.000Z",
  state: "canceled",
  durationMs: 62_000,
}

describe.each(SURFACES)("an instance's history with %s", (_surface, slotsOf) => {
  function tableOf(path: readonly PathRowData[], locale = "en") {
    const { container } = render(
      <LocaleProvider locale={locale}>
        <HistoryTable path={path} nameOf={nameOf} slots={slotsOf().slots} />
      </LocaleProvider>,
    )
    return container
  }

  it("lists each element the instance ran through, its state, its times and how long it took", () => {
    const container = tableOf([CANCELLED, ...WORLD_SCREENS.instance.path])
    const table = within(container).getByRole("table", { name: "History" })
    const rows = [...table.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll("td")].map((cell) => cell.textContent),
    )

    expect([...table.querySelectorAll("th")].map((head) => head.textContent)).toEqual([
      "Element",
      "State",
      "Started",
      "Ended",
      "Duration",
    ])
    expect(rows.map(([element, state, , , duration]) => [element, state, duration])).toEqual([
      ["Old step", "Cancelled", "1m 2s"],
      ["Dispatch requested", "Completed", "1s"],
      ["Print shipping label", "Running", "—"],
    ])
    expect(rows[1]?.[2]).toMatch(/^(\w{3} \d{1,2}, )?08:00:00\.000 · /)
    expect(rows[2]?.[3]).toBe("—")
  })

  // A parallel multi-instance activity starts its runs at one instant: the same element and start.
  it("keeps each run of an element that started at one instant apart, through a refresh", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const started = "2026-10-21T08:00:01.000Z"
    const run: PathRowData = {
      elementId: "Activity_PrintShippingLabel",
      startedAt: started,
      state: "active",
    }
    const ended: PathRowData = {
      ...run,
      endedAt: "2026-10-21T08:00:02.000Z",
      state: "completed",
      durationMs: 1000,
    }
    const table = (path: readonly PathRowData[]) => (
      <LocaleProvider locale="en">
        <HistoryTable path={path} nameOf={nameOf} slots={slotsOf().slots} />
      </LocaleProvider>
    )
    const { container, rerender } = render(table([run, run, run]))
    const rows = [...container.querySelectorAll("tbody tr")]
    rerender(table([ended, run, run]))
    const states = [...container.querySelectorAll("tbody tr td:nth-child(2)")].map(
      (cell) => cell.textContent,
    )

    expect(states).toEqual(["Completed", "Running", "Running"])
    // The read keeps the order of one start's runs, so each run keeps its row's node.
    const refreshed = [...container.querySelectorAll("tbody tr")]
    expect(refreshed).toHaveLength(3)
    refreshed.forEach((row, index) => expect(row).toBe(rows[index]))
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  })

  it("says that the engine has no history where the path is empty, in English and German", () => {
    expect(tableOf([]).textContent).toContain("The engine has no history for this instance.")
    cleanup()
    expect(tableOf([], "de").textContent).toContain(
      "Die Engine hat keinen Verlauf für diese Instanz.",
    )
  })
})

describe("an instance's history in German", () => {
  it("names its columns and states in the kit's German words", () => {
    const { container } = render(
      <LocaleProvider locale="de">
        <HistoryTable path={[CANCELLED]} nameOf={nameOf} slots={SURFACES[1][1]().slots} />
      </LocaleProvider>,
    )
    const table = within(container).getByRole("table", { name: "Verlauf" })

    expect([...table.querySelectorAll("th")].map((head) => head.textContent)).toEqual([
      "Element",
      "Zustand",
      "Gestartet",
      "Beendet",
      "Dauer",
    ])
    expect(table.querySelector("tbody td:nth-child(2)")?.textContent).toBe("Abgebrochen")
  })
})
