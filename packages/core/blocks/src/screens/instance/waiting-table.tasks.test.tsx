// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { WaitRowData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { SURFACES } from "./instance-slots.test-support.js"
import { WaitingTable } from "./waiting-table.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const SINCE = "2026-10-21T08:00:00.000Z"
const CREATED = "2026-10-21T08:05:00.000Z"
const KEY = "2251799813685300"

/** A user task's waits: one naming its task, its creation and its priority, one naming none. */
const TASK_WAITS: readonly WaitRowData[] = [
  {
    elementId: "Task_Review",
    kind: "userTask",
    since: SINCE,
    liesIn: null,
    assignee: "mia",
    taskId: KEY,
    createdAt: CREATED,
    priority: 75,
  },
  { elementId: "Task_Free", kind: "userTask", since: SINCE, liesIn: null },
]

function rowsOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>("tbody tr")]
}

function cellsOf(row: HTMLElement | undefined): string[] {
  return [...(row?.querySelectorAll("td") ?? [])].map((cell) => cell.textContent)
}

describe.each(SURFACES)("a user task's wait, with %s", (_surface, slotsOf) => {
  it("names its task by its short id, the whole id in its title, and its priority", () => {
    const { container } = render(
      <WaitingTable
        engine="prod-a"
        waits={TASK_WAITS}
        nameOf={(elementId) => elementId}
        slots={slotsOf().slots}
      />,
    )
    const [named, bare] = rowsOf(container)

    expect(cellsOf(named)[2]).toBe("Assigned to mia · task …13685300 · priority 75")
    expect(within(named!).getByTitle(KEY).textContent).toBe(" · task …13685300")
    expect(cellsOf(bare)[2]).toBe("Unassigned")
  })

  it("waits since its task's creation where the engine names it, else since its element's start", () => {
    const { container } = render(
      <WaitingTable
        engine="prod-a"
        waits={TASK_WAITS}
        nameOf={(elementId) => elementId}
        slots={slotsOf().slots}
      />,
    )
    const [named, bare] = rowsOf(container)

    expect(cellsOf(named)[3]).toMatch(/^(\w{3} \d{1,2}, )?08:05 · /)
    expect(cellsOf(bare)[3]).toMatch(/^(\w{3} \d{1,2}, )?08:00 · /)
  })
})

describe("a user task's wait", () => {
  it("words its task and its priority in German", () => {
    const { slots } = SURFACES[0][1]()
    const { container } = render(
      <LocaleProvider locale="de">
        <WaitingTable
          engine="prod-a"
          waits={TASK_WAITS}
          nameOf={(elementId) => elementId}
          slots={slots}
        />
      </LocaleProvider>,
    )

    expect(cellsOf(rowsOf(container)[0])[2]).toBe(
      "Zugewiesen an mia · Aufgabe …13685300 · Priorität 75",
    )
  })
})
