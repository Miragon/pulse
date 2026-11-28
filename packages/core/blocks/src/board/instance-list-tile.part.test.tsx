// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { BoardFilter, InstanceListData } from "@miragon/pulse-board"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { BoardTile } from "./board-grid.js"
import { testSlots } from "./slots.test-support.js"
import { INSTANCES } from "./tiles.test-support.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

/**
 * A board's list of the instances with incident where one engine listed a part of them (Camunda 7
 * past the 5,000 it lists, owner decision 2026-11-28): its group says the rows may miss newer ones
 * and what narrows the filter, never a narrowing the filter holds already.
 */
function listOf(filter: BoardFilter): InstanceListData {
  const [local, test] = INSTANCES.groups
  return {
    ...INSTANCES,
    widget: { ...INSTANCES.widget, filter },
    groups: [{ ...local!, total: { count: 12_000 }, part: true }, test!],
  }
}

function partNotes(filter: BoardFilter, locale = "en"): string[] {
  const { container } = render(
    <LocaleProvider locale={locale}>
      <BoardTile tile={listOf(filter)} slots={testSlots().slots} />
    </LocaleProvider>,
  )
  const tile = within(container).getByRole("region")
  return [...tile.querySelectorAll('[data-part="group-part"]')].map((node) => node.textContent)
}

const WITH_INCIDENT: BoardFilter = { state: "running", withIncident: true }

describe("an instance list an engine listed a part of", () => {
  it("says its rows may miss newer instances and asks for a process or a business key", () => {
    expect(partNotes(WITH_INCIDENT)).toEqual([
      "local: the rows may miss newer instances. Narrow the filter by process or business key to see them all.",
    ])
  })

  it("asks only for what the filter does not narrow yet", () => {
    expect(partNotes({ ...WITH_INCIDENT, process: "pulse-order" })).toEqual([
      "local: the rows may miss newer instances. Narrow the filter by business key to see them all.",
    ])
    cleanup()
    expect(partNotes({ ...WITH_INCIDENT, businessKey: "ORD-1" })).toEqual([
      "local: the rows may miss newer instances. Narrow the filter by process to see them all.",
    ])
    cleanup()
    expect(partNotes({ ...WITH_INCIDENT, process: "pulse-order", businessKey: "ORD-1" })).toEqual([
      "local: the rows may miss newer instances.",
    ])
  })

  it("speaks German with a German locale", () => {
    expect(partNotes(WITH_INCIDENT, "de")).toEqual([
      "local: Vielleicht fehlen neuere Instanzen. Grenz den Filter nach Prozess oder Geschäftsschlüssel ein, dann siehst du alle.",
    ])
  })

  it("says nothing of a whole list", () => {
    const { container } = render(<BoardTile tile={INSTANCES} slots={testSlots().slots} />)

    expect(container.querySelector('[data-part="group-part"]')).toBeNull()
  })
})
