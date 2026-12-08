// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { CauseFilterData, CauseListData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { IncidentsByCause } from "./incidents-by-cause.js"
import {
  bodyRows,
  cause,
  head,
  inboxSlots,
  list,
  merged,
  seen,
  STOPPED,
} from "./causes.test-support.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const GE = "≥ "

/** The block over `lists` read with `filter`, the times of its rows left out of its rows' text. */
function shown(lists: readonly CauseListData[], filter: CauseFilterData, unread: string[] = []) {
  const onOlder = vi.fn()
  const { slots, asked } = inboxSlots()
  const { container } = render(
    <LocaleProvider locale="en">
      <IncidentsByCause
        causes={merged(lists, unread)}
        filter={filter}
        onOlder={onOlder}
        slots={slots}
      />
    </LocaleProvider>,
  )
  container.querySelectorAll("[data-part=cause-newest]").forEach((time) => {
    time.textContent = "t"
  })
  return { container, onOlder, asked }
}

/** Order in two tenants of a view of Order, its read stopped: north read in part, south not at all. */
const ORDER = { bpmnProcessId: "order" }
const ORDER_ONLY = list(
  "prod-1",
  [
    head("order", {
      name: "Order",
      tenantId: "north",
      incidents: 1212,
      read: 728,
      lastHour: 5,
      lastHourAtLeast: true,
      moreCauses: 2,
    }),
    head("order", { name: "Order", tenantId: "south", incidents: 30, read: 0 }),
  ],
  [
    cause("order", "charge", {
      tenantId: "north",
      count: 728,
      countAtLeast: true,
      lastHour: 5,
      lastHourAtLeast: true,
    }),
  ],
  { filter: ORDER, read: STOPPED },
)

/** A view of the failed jobs, narrowed past process and tenant, its read stopped. */
const FAILED_JOBS = { type: "failedJob" }
const BY_TYPE = list(
  "prod-1",
  [
    head("order", { name: "Order", incidents: 700, read: 700, moreCauses: 3 }),
    head("label", { incidents: 4, read: 4, lastHour: 2, lastHourAtLeast: true }),
  ],
  [
    cause("order", "charge", { count: 700, countAtLeast: true }),
    cause("label", "render", { count: 4, countAtLeast: true, lastHour: 2 }),
  ],
  { filter: FAILED_JOBS, read: STOPPED },
)

describe("IncidentsByCause: a view of one process whose read stopped", () => {
  it("says in each tenant's foot how many it grouped, or that its incidents are older, and reads older ones", () => {
    const { container, onOlder } = shown([ORDER_ONLY], ORDER)

    expect(bodyRows(container)).toEqual([
      `head: Order order · tenant north · 1,212 open incidents · ${GE}5 in the last hour`,
      `charge | Failed job | charge failed | ${GE}5 | t | ${GE}728`,
      "foot: 2 more causes. Only the newest 728 are grouped here. Show older incidents",
      "head: Order order · tenant south · 30 open incidents",
      "foot: Its incidents are older than those grouped here. Show older incidents",
    ])
    fireEvent.click(container.querySelector("[data-part=show-older]")!)
    expect(onOlder).toHaveBeenCalledWith(STOPPED.olderBefore)
  })

  it("offers no process alone, and no older incidents where the read names none", () => {
    const { container } = shown([{ ...ORDER_ONLY, read: { ...STOPPED, olderBefore: null } }], ORDER)

    expect(container.querySelector("[data-part=show-process]")).toBeNull()
    expect(container.querySelector("[data-part=show-older]")).toBeNull()
    expect(bodyRows(container)[2]).toBe(
      "foot: 2 more causes. Only the newest 728 are grouped here. ",
    )
  })
})

describe("IncidentsByCause: a view narrowed past process and tenant", () => {
  it("counts every head from the read, says no part of a process, and reads older incidents above the table", () => {
    const { container, onOlder } = shown([BY_TYPE], FAILED_JOBS, ["prod-4"])

    expect(bodyRows(container)).toEqual([
      `head: label · ${GE}4 open incidents · ${GE}2 in the last hour`,
      `render | Failed job | render failed | prod-1 | 2 | t | ${GE}4`,
      `head: Order order · ${GE}700 open incidents`,
      `charge | Failed job | charge failed | prod-1 | 0 | t | ${GE}700`,
      "foot: 3 more causes. Show this process alone",
    ])
    const older = container.querySelector("[data-part=causes-older]")
    expect(seen(older!)).toBe("Show older incidents")
    expect(container.textContent).not.toContain("2,000")
    fireEvent.click(older!.querySelector("button")!)
    expect(onOlder).toHaveBeenCalledWith(STOPPED.olderBefore)
  })

  it("offers no way on where the read names none, and none where it was complete or not narrowed", () => {
    const stopped = shown([{ ...BY_TYPE, read: { ...STOPPED, olderBefore: null } }], FAILED_JOBS)
    expect(stopped.container.querySelector("[data-part=causes-older]")).toBeNull()
    cleanup()
    const whole = { limit: 2000, incidents: 704, complete: true, olderBefore: null }
    const read = shown([{ ...BY_TYPE, read: whole }], FAILED_JOBS)
    expect(read.container.querySelector("[data-part=causes-older]")).toBeNull()
    cleanup()
    const unnarrowed = shown([{ ...BY_TYPE, filter: {} }], {})
    expect(unnarrowed.container.querySelector("[data-part=causes-older]")).toBeNull()
  })
})

describe("IncidentsByCause: a view of one message, which no engine filters by", () => {
  const MESSAGE = { signature: "card declined for <v>" }
  const matched = (processes: Parameters<typeof list>[1], groups: Parameters<typeof list>[2]) =>
    list("prod-1", processes, groups, { filter: MESSAGE, read: STOPPED })

  it("counts the matches its stopped read held as a lower bound, never the incidents it read, and reads older ones", () => {
    const { container, onOlder } = shown(
      [
        matched(
          [head("order", { incidents: 12, incidentsAtLeast: true, read: 12 })],
          [
            cause("order", "charge", {
              signature: MESSAGE.signature,
              count: 12,
              countAtLeast: true,
            }),
          ],
        ),
      ],
      MESSAGE,
    )

    expect(
      [...container.querySelectorAll("[data-part=causes-summary] p")].map((line) => seen(line)),
    ).toEqual([
      `${GE}12 open incidents in 1 process, all versions; 0 in the last hour. Grouped from each engine's newest incidents, ≥ where a read stopped.`,
      "Show older incidents",
    ])
    expect(bodyRows(container)).toEqual([
      `head: order · ${GE}12 open incidents`,
      `charge | Failed job | charge failed | 0 | t | ${GE}12`,
    ])
    expect(container.textContent).not.toContain("2,000")
    fireEvent.click(container.querySelector("[data-part=show-older]")!)
    expect(onOlder).toHaveBeenCalledWith(STOPPED.olderBefore)
  })

  it("says none of the incidents read match, and offers the older ones, never that it grouped them", () => {
    const { container } = shown([matched([], [])], MESSAGE)

    expect(
      [...container.querySelectorAll("[data-part=causes-summary] p")].map((line) => seen(line)),
    ).toEqual(["Show older incidents"])
    expect(bodyRows(container)).toEqual(["empty: No open incidents match these filters."])
  })
})

describe("IncidentsByCause: a head raised to the read of a stopped engine", () => {
  const PAYMENT = { bpmnProcessId: "payment" }
  const raised = (filter: CauseFilterData) =>
    list(
      "c8-prod",
      [head("payment", { name: "Payment", incidents: 1000, incidentsAtLeast: true, read: 1000 })],
      [cause("payment", "card", { type: "JOB_NO_RETRIES", count: 1000, countAtLeast: true })],
      { filter, read: { ...STOPPED, limit: 1000, incidents: 1000 } },
    )

  it("may count more than the read, so a view of the process reads older incidents", () => {
    const { container, onOlder } = shown([raised(PAYMENT)], PAYMENT)

    expect(bodyRows(container).at(-1)).toBe(
      "foot: Only the newest 1,000 are grouped here. Show older incidents",
    )
    fireEvent.click(container.querySelector("[data-part=show-older]")!)
    expect(onOlder).toHaveBeenCalledWith(STOPPED.olderBefore)
  })

  it("and a view of every process shows the process alone", () => {
    const { container } = shown([raised({})], {})

    expect(bodyRows(container).at(-1)).toBe(
      "foot: Only the newest 1,000 of this process are grouped here. Show this process alone",
    )
  })
})

describe("IncidentsByCause: the bounds of the counts", () => {
  it("counts the causes left out as a lower bound where two engines head a process", () => {
    const part = (engine: string, more: number) =>
      list(
        engine,
        [head("order", { incidents: 5, read: 5, moreCauses: more })],
        [cause("order", "charge", { count: 5 })],
      )
    const { container } = shown([part("prod-1", 2), part("prod-2", 1)], {})

    expect(bodyRows(container).at(-1)).toBe(`foot: ${GE}2 more causes. Show this process alone`)
  })

  it("says nothing of a process read whole, or one whose engine read whole though it heads more", () => {
    const whole = list(
      "prod-2",
      [head("order", { incidents: 9, read: 4 })],
      [cause("order", "charge", { count: 4 })],
    )
    const { container } = shown([whole], {})

    expect(bodyRows(container)).toEqual([
      "head: order · 9 open incidents",
      "charge | Failed job | charge failed | 0 | t | 4",
    ])
  })

  it("names a cause's element by its id where the surface has no name for it, never blank", () => {
    const { container } = shown([BY_TYPE], FAILED_JOBS)

    expect(
      [...container.querySelectorAll("tr[data-row-target] td:first-child")].map(
        (cell) => cell.textContent,
      ),
    ).toEqual(["render", "charge"])
  })
})
