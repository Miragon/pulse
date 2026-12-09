// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { setFormatLocale } from "@miragon/pulse-ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import {
  cause,
  head,
  incident,
  list,
  NOW,
  renderIncidents,
  STOPPED,
  unreachable,
} from "./incidents.test-support.js"

/**
 * The incident screen's cause mode (#671 S7a, the design's 2.4): where the address names a cause's
 * element, type and message, its incidents of every engine newest first, its counts summed, its
 * h1 the element, its ways on, Load more reading each engine's next page in its lane, a page that
 * failed said beside it, a row opening its instance with the incident in focus.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const FILTER = {
  bpmnProcessId: "order",
  elementId: "charge",
  type: "failedJob",
  signature: "charge failed",
}

/** An engine's first page at the cause: its group, its rows and its next cursor. */
const first = (engine: string, ids: readonly [string, number][], next: string | null) =>
  list(
    engine,
    [head("order", { name: "Order", incidents: 600, read: ids.length })],
    [cause("order", "charge", { count: ids.length, countAtLeast: true })],
    {
      read: STOPPED,
      filter: FILTER,
      cause: {
        atElement: { count: 300 },
        rows: ids.map(([id, seconds]) => incident(id, seconds)),
        next,
      },
    },
  )

/** An engine's later page at the cause. */
const later = (engine: string, ids: readonly [string, number][]) => ({
  ...first(engine, ids, null),
  totals: null,
  processes: null,
  groups: null,
  types: null,
})

const instances = () =>
  [
    ...screen
      .getByRole("table", { name: "Incidents with this cause" })
      .querySelectorAll("tbody > tr"),
  ].map((row) => row.querySelector("td:nth-child(2)")?.textContent ?? "")

describe("a cause across engines", () => {
  it("lists its incidents of every engine newest first, its counts summed, its h1 the element", async () => {
    renderIncidents({
      engines: ["prod-1", "prod-2"],
      filter: FILTER,
      causes: ({ engine }) =>
        engine === "prod-1"
          ? first(
              "prod-1",
              [
                ["a", 10],
                ["c", 300],
              ],
              null,
            )
          : first("prod-2", [["b", 60]], null),
    })

    expect(await screen.findByRole("heading", { level: 1, name: "charge" })).toBeTruthy()
    await screen.findByRole("table", { name: "Incidents with this cause" })
    expect(instances().map((text) => text.slice(0, 4))).toEqual(["pi-a", "pi-b", "pi-c"])
    expect(
      screen.getByText(/^600$|^600 /, { selector: "[data-part=cause-at-element] *" }),
    ).toBeTruthy()
  })

  it("names an engine still reading and counts it among the engines in view until it answers", async () => {
    renderIncidents({
      engines: ["prod-1", "prod-2"],
      filter: FILTER,
      causes: ({ engine }) =>
        engine === "prod-1" ? first("prod-1", [["a", 10]], null) : new Promise(() => undefined),
    })

    await screen.findByRole("table", { name: "Incidents with this cause" })
    const head = document.querySelector<HTMLElement>("[data-part=cause-head]")!
    expect(within(head).getByText("Counted on 1 of 2 engines.")).toBeTruthy()
    expect(within(head).getByText("Still reading prod-2.")).toBeTruthy()
    // Its rows' region is busy while an engine reads.
    expect(document.querySelector("[data-slot=incidents-screen] [aria-busy=true]")).not.toBeNull()
  })

  it("leads to every place its message fails, and to its process where it lies in one on one engine", async () => {
    const { navigate } = renderIncidents({
      engines: ["prod-1"],
      filter: FILTER,
      causes: () => first("prod-1", [["a", 10]], null),
    })

    const elsewhere = await screen.findByRole("link", { name: "Where else this message fails" })
    expect(elsewhere.getAttribute("href")).toBe("/app/incidents?signature=charge+failed")
    const process = screen.getByRole("link", { name: "View process" })
    expect(process.getAttribute("href")).toBe("/app/engines/prod-1/processes/order")
    fireEvent.click(elsewhere)
    expect(navigate).toHaveBeenLastCalledWith("/app/incidents?signature=charge+failed")
  })

  it("loads each engine's next page with Load more, in its lane, the rows joining newest first", async () => {
    const { calls } = renderIncidents({
      engines: ["prod-1", "prod-2"],
      filter: FILTER,
      causes: ({ engine, after }) => {
        if (after === "p1-2") return later("prod-1", [["d", 400]])
        return engine === "prod-1"
          ? first("prod-1", [["a", 10]], "p1-2")
          : first("prod-2", [["b", 60]], null)
      },
    })

    await screen.findByRole("table", { name: "Incidents with this cause" })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Load more" }))
    })
    await waitFor(() => expect(instances()).toHaveLength(3))
    expect(instances().map((text) => text.slice(0, 4))).toEqual(["pi-a", "pi-b", "pi-d"])
    expect(
      calls.filter(({ name, args }) => name === CAUSES_FEED && args.after !== undefined),
    ).toEqual([
      {
        name: CAUSES_FEED,
        args: {
          engine: "prod-1",
          process: "order",
          activityId: "charge",
          incidentType: "failedJob",
          messageSignature: "charge failed",
          after: "p1-2",
        },
      },
    ])
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("says a later page that failed beside Load more, its Try again reading it anew", async () => {
    let failing = true
    renderIncidents({
      engines: ["prod-1"],
      filter: FILTER,
      causes: ({ after }) => {
        if (after === undefined) return first("prod-1", [["a", 10]], "p1-2")
        return failing ? unreachable("prod-1") : later("prod-1", [["d", 400]])
      },
    })

    await screen.findByRole("table", { name: "Incidents with this cause" })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Load more" }))
    })
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("More incidents couldn't be loaded")
    failing = false
    await act(async () => {
      fireEvent.click(within(alert).getByRole("button", { name: "Try again" }))
    })
    await waitFor(() => expect(instances()).toHaveLength(2))
  })

  it("opens a row's instance with the incident in focus, and its search names the entry anew", async () => {
    const { navigate, moves } = renderIncidents({
      engines: ["prod-1"],
      filter: FILTER,
      causes: () => first("prod-1", [["a", 10]], null),
    })

    const table = await screen.findByRole("table", { name: "Incidents with this cause" })
    const [row] = within(table).getAllByRole("row", { name: /^Incident in instance/ })
    fireEvent.keyDown(row, { key: "Enter" })
    expect(navigate).toHaveBeenLastCalledWith("/app/engines/prod-1/instances/pi-a/incidents/a")
    const search = screen.getByRole("searchbox", { name: "Search instance or incident ID" })
    fireEvent.change(search, { target: { value: "pi-a" } })
    fireEvent.keyDown(search, { key: "Enter" })
    expect(moves.refine).toHaveBeenLastCalledWith({ ...FILTER, search: "pi-a" })
    // Its element, type and message are its address: Escape clears none of them.
    fireEvent.keyDown(table, { key: "Escape" })
    expect(moves.refine).toHaveBeenCalledTimes(1)
  })
})
