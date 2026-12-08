// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import { CauseLists, type CauseFilterData, type CauseListsData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { IncidentsByCause } from "./incidents-by-cause.js"
import {
  bodyRows,
  C8_PROD,
  cause,
  head,
  inboxSlots,
  list,
  merged,
  NOW,
  PROD_1,
  PROD_2,
} from "./causes.test-support.js"
import type { InboxSlots } from "./inbox-slots.js"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

function shown(
  causes: CauseListsData,
  slots: InboxSlots,
  { filter = {}, locale = "en" }: { filter?: CauseFilterData; locale?: string } = {},
) {
  return render(
    <LocaleProvider locale={locale}>
      <IncidentsByCause
        causes={causes}
        filter={filter}
        elementName={(cause) => (cause.elementId === "charge" ? "Charge payment" : undefined)}
        onOlder={vi.fn()}
        slots={slots}
      />
    </LocaleProvider>,
  ).container
}

/** The kit's lower bound: `≥` and a no-break space before the figure. */
const GE = "≥\u00a0"

const heads = (container: HTMLElement) =>
  [...container.querySelectorAll("thead th")].map((head) => head.textContent)

describe("IncidentsByCause on one engine", () => {
  it("puts each process's causes under its head in the screen's order, the count last", () => {
    const container = shown(merged([PROD_1]), inboxSlots().slots)

    expect(heads(container)).toEqual([
      "Element",
      "Type",
      "Cause",
      "Last hour",
      "Newest",
      "Incidents",
    ])
    expect(bodyRows(container)).toEqual([
      "head: Order order · 1,212 open incidents · 24 in the last hour",
      `Charge payment charge | Failed job | charge failed | ${GE}24 | 1m ago | ${GE}640`,
      `reserve | Failed job | reserve failed | 0 | 1m ago | ${GE}88`,
      "foot: Only the newest 728 of this process are grouped here. Show this process alone",
      "head: Label label · tenant north · 96 open incidents",
      "render | Failed job | render failed | 0 | 1m ago | 96",
      "foot: 12 more causes. Show this process alone",
      "head: audit · 40 open incidents",
      "foot: Its incidents are older than those grouped here. Show this process alone",
    ])
  })

  it("says the sum it stands on, and that a stopped read grouped the newest incidents alone", () => {
    const container = shown(merged([PROD_1]), inboxSlots().slots)

    expect(container.querySelector("[data-part=causes-summary]")?.textContent).toBe(
      "1,348 open incidents in 3 processes, all versions; 24 in the last hour. Grouped from each engine's newest incidents, ≥ where a read stopped.",
    )
    expect(
      shown(merged([PROD_2]), inboxSlots().slots).querySelector("[data-part=causes-summary]")
        ?.textContent,
    ).toBe("12 open incidents in 1 process, all versions; 3 in the last hour.")
  })

  it("marks each head's incidents with the alarm icon and its words, never a row's count", () => {
    const container = shown(merged([PROD_1]), inboxSlots().slots)
    const counts = [...container.querySelectorAll("[data-part=cause-process-incidents]")]

    expect(counts.map((count) => count.getAttribute("data-tone"))).toEqual([
      "danger",
      "danger",
      "danger",
    ])
    expect(counts.map((count) => count.querySelector("svg") !== null)).toEqual([true, true, true])
    expect(counts[0]?.textContent).toBe("1,212Has open incidents")
    expect(container.querySelectorAll("[data-part=cause-count] svg")).toHaveLength(0)
  })

  it("names each row by its type at its element in its process, its whole message and its counts", () => {
    const container = shown(merged([PROD_1]), inboxSlots().slots)
    const rows = [...container.querySelectorAll("tr[data-row-target]")]

    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      `Failed job at Charge payment in Order: charge failed. ${GE}640 incidents, ${GE}24 in the last hour`,
      `Failed job at reserve in Order: reserve failed. ${GE}88 incidents, 0 in the last hour`,
      "Failed job at render in Label: render failed. 96 incidents, 0 in the last hour",
    ])
  })
})

describe("IncidentsByCause across engines", () => {
  const causes = () => merged([PROD_1, PROD_2, C8_PROD])

  it("adds the engines that hold a cause, the first and how many more, all in its title", () => {
    const container = shown(causes(), inboxSlots().slots)
    const engines = [...container.querySelectorAll("[data-part=cause-engines]")]

    expect(heads(container)).toEqual([
      "Element",
      "Type",
      "Cause",
      "Engines",
      "Last hour",
      "Newest",
      "Incidents",
    ])
    expect(engines.map((cell) => [cell.textContent, cell.getAttribute("title")])).toEqual([
      ["c8-prod", "c8-prod"],
      ["prod-1 +1", "prod-1, prod-2"],
      ["prod-1", "prod-1"],
      ["prod-1", "prod-1"],
    ])
    expect(container.querySelector("[data-part=causes-summary]")?.textContent).toBe(
      `${GE}11,360 open incidents in 4 processes on 3 engines, all versions; 64 in the last hour. Grouped from each engine's newest incidents, ≥ where a read stopped.`,
    )
  })

  it("words a cluster's type in words too, and a process the cluster stopped counting as a lower bound", () => {
    const container = shown(causes(), inboxSlots().slots)

    expect(bodyRows(container).slice(0, 2)).toEqual([
      `head: Payment payment · ${GE}10,000 open incidents · 37 in the last hour`,
      `card | Job no retries | card failed | c8-prod | 37 | 1m ago | ${GE}912`,
    ])
  })
})

describe("IncidentsByCause: a row opens its cause and copies its newest message", () => {
  it("opens on a click and on Enter, Ctrl or Cmd held beside the view, and copies on Ctrl+C", () => {
    const { slots, asked } = inboxSlots()
    const container = shown(merged([PROD_1]), slots)
    const [charge] = [...container.querySelectorAll<HTMLElement>("tr[data-row-target]")]

    fireEvent.click(charge!)
    fireEvent.keyDown(charge!, { key: "Enter", ctrlKey: true })
    fireEvent.keyDown(charge!, { key: "c", ctrlKey: true })

    const key = JSON.stringify(["charge", "failedJob", "charge failed"])
    expect(asked.causes).toEqual([
      { key, how: { toSide: false } },
      { key, how: { toSide: true } },
    ])
    expect(asked.copied).toEqual([{ text: "charge failed", label: "incident message" }])
  })

  it("keeps one tab stop for the rows, and the heads and feet take none", () => {
    const container = shown(merged([PROD_1]), inboxSlots().slots)
    const rows = [...container.querySelectorAll<HTMLTableRowElement>("tbody > tr")]

    expect(rows.map((row) => row.getAttribute("tabindex"))).toEqual([
      null,
      "0",
      "-1",
      null,
      null,
      "-1",
      null,
      null,
      null,
    ])
    expect(
      container.querySelector("[data-slot=data-table-group-head] th")?.getAttribute("scope"),
    ).toBe("row")
  })

  it("tells a screen reader that Ctrl or Cmd+C copies the newest incident message", () => {
    const container = shown(merged([PROD_1]), inboxSlots().slots)
    const row = container.querySelector("tr[data-row-target]")
    const hint = document.getElementById(row?.getAttribute("aria-describedby") ?? "")

    expect(hint?.textContent).toBe(
      "Enter opens the cause, Ctrl or Cmd+C copies its newest incident message, up to its first 300 characters.",
    )
  })

  it("marks a message the list may have cut, in its cell, its title and its row's name, and names its copy the start", () => {
    const start = "x".repeat(CauseLists.MESSAGE_LENGTH)
    const { slots, asked } = inboxSlots()
    const long = list("prod-1", [head("order")], [cause("order", "charge", { message: start })])
    const container = shown(merged([long]), slots)
    const row = container.querySelector<HTMLElement>("tr[data-row-target]")
    const cell = container.querySelector("[data-part=cause-message]")

    expect([cell?.textContent, cell?.getAttribute("title")]).toEqual([`${start}…`, `${start}…`])
    expect(cell?.getAttribute("data-state")).toBe("cut")
    expect(row?.getAttribute("aria-label")).toContain(`: ${start}…. `)
    fireEvent.keyDown(row!, { key: "c", ctrlKey: true })
    expect(asked.copied).toEqual([{ text: start, label: "start of the incident message" }])
    expect(
      shown(merged([PROD_2]), slots)
        .querySelector("[data-part=cause-message]")
        ?.getAttribute("data-state"),
    ).toBeNull()
  })

  it("links a row to its cause and a foot to its process, every click but a plain one the browser's", () => {
    const { slots, asked } = inboxSlots(true)
    const container = shown(merged([PROD_1]), slots)
    const link = container.querySelector<HTMLAnchorElement>("a[data-part=show-process]")

    expect(container.querySelector("tr[data-row-target]")?.getAttribute("data-href")).toBe(
      "/causes/charge",
    )
    expect(link?.getAttribute("href")).toBe("/processes/order")
    for (const keys of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
    ]) {
      expect(fireEvent.click(link!, keys)).toBe(true)
    }
    expect(fireEvent.click(link!, { button: 1 })).toBe(true)
    expect(asked.processes).toEqual([])
    fireEvent.click(link!)
    expect(asked.processes).toEqual([{ id: "order", how: { toSide: false } }])
  })

  it("shows a process alone from its foot, beside the view with Ctrl or Cmd, where it has no address", () => {
    const { slots, asked } = inboxSlots()
    const container = shown(merged([PROD_1]), slots)
    const [order, label] = [...container.querySelectorAll("button[data-part=show-process]")]

    fireEvent.click(order!)
    fireEvent.click(label!, { metaKey: true })
    expect(asked.processes).toEqual([
      { id: "order", how: { toSide: false } },
      { id: "label", how: { toSide: true } },
    ])
  })
})
