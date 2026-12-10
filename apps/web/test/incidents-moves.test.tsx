// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { setFormatLocale } from "@miragon/pulse-ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import {
  cause,
  enginesCalled,
  head,
  incident,
  list,
  NOW,
  PROD_1,
  renderIncidents,
  STOPPED,
} from "./incidents.test-support.js"

/**
 * The incident screen's ways on and its Refresh (#671 S7a, the design's 2.1, 2.5 and 2.9): a
 * drill's chips removed one by one and every filter cleared, Show older past a stopped read, a
 * cause of a tenant's process opened in its tenant, a cause across engines without View process,
 * and the Refresh reading every engine and its notice again.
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

describe("the filter bar's chips and Clear filters", () => {
  it("removes one chip, the others kept, and clears every filter at once", async () => {
    const { moves, container } = renderIncidents({
      engines: ["prod-1"],
      causes: () => PROD_1,
      filter: { type: "failedJob", signature: "charge failed", search: "charge" },
    })

    await screen.findByRole("table", { name: "Incidents by cause" })
    const chip = container.querySelector<HTMLElement>("[data-slot=condition-chip]")!
    fireEvent.click(within(chip).getByRole("button"))
    expect(moves.refine).toHaveBeenLastCalledWith({
      type: "failedJob",
      signature: undefined,
      search: "charge",
    })
    const bar = screen.getByRole("group", { name: "Filter the incidents" })
    fireEvent.click(within(bar).getByRole("button", { name: "Clear filters" }))
    expect(moves.refine).toHaveBeenLastCalledWith({})
  })
})

describe("a view of one process whose read stopped", () => {
  it("reads the incidents raised before the oldest one read with Show older, in the same entry", async () => {
    const { moves } = renderIncidents({
      engines: ["prod-1"],
      causes: () => ({ ...PROD_1, filter: { bpmnProcessId: "order" } }),
      filter: { bpmnProcessId: "order" },
    })

    const table = await screen.findByRole("table", { name: "Incidents by cause" })
    fireEvent.click(within(table).getByRole("button", { name: "Show older incidents" }))
    expect(moves.refine).toHaveBeenLastCalledWith({
      bpmnProcessId: "order",
      before: STOPPED.olderBefore,
    })
    expect(moves.open).not.toHaveBeenCalled()
  })
})

describe("a cause of a process in a tenant", () => {
  it("opens in its tenant, and its process screen there where it lies on one engine", async () => {
    const tenanted = list(
      "prod-1",
      [head("label", { name: "Label", tenantId: "north" })],
      [cause("label", "render", { tenantId: "north" })],
    )
    const { moves } = renderIncidents({ engines: ["prod-1"], causes: () => tenanted })

    const table = await screen.findByRole("table", { name: "Incidents by cause" })
    const [row] = within(table).getAllByRole("row", { name: /^Failed job at render/ })
    expect(row?.getAttribute("data-href")).toBe(
      "/app/incidents?process=label&tenant=north&element=render&type=failedJob&signature=render+failed",
    )
    fireEvent.keyDown(row, { key: "Enter" })
    expect(moves.open).toHaveBeenLastCalledWith({
      bpmnProcessId: "label",
      tenantId: "north",
      elementId: "render",
      type: "failedJob",
      signature: "render failed",
    })
    cleanup()
    renderIncidents({
      engines: ["prod-1"],
      filter: {
        bpmnProcessId: "label",
        tenantId: "north",
        elementId: "render",
        type: "failedJob",
        signature: "render failed",
      },
      causes: () => ({ ...tenanted, cause: { rows: [incident("r", 30)], next: null } }),
    })
    const process = await screen.findByRole("link", { name: "View process" })
    expect(process.getAttribute("href")).toBe("/app/engines/prod-1/processes/label?tenant=north")
  })

  it("offers no process screen where the cause lies on two engines", async () => {
    const one = (engine: string) =>
      list(engine, [head("order")], [cause("order", "charge")], {
        cause: { rows: [incident(`${engine}-i`, 30)], next: null },
      })
    renderIncidents({
      engines: ["prod-1", "prod-2"],
      filter: { elementId: "charge", type: "failedJob", signature: "charge failed" },
      causes: ({ engine }) => one(engine),
    })

    expect(await screen.findByRole("link", { name: "Where else this message fails" })).toBeTruthy()
    expect(screen.queryByRole("link", { name: "View process" })).toBeNull()
  })
})

describe("the Refresh", () => {
  it("reads every engine and its notice again, the rows kept while they read", async () => {
    const { calls } = renderIncidents({ engines: ["prod-1"], causes: () => PROD_1 })

    await screen.findByText("prod-1: 4 incidents outside any process")
    expect(enginesCalled(calls, CAUSES_FEED)).toEqual(["prod-1"])
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    })
    await waitFor(() => expect(enginesCalled(calls, CAUSES_FEED)).toEqual(["prod-1", "prod-1"]))
    await waitFor(() =>
      expect(enginesCalled(calls, "engine_screen_verdict_data")).toEqual(["prod-1", "prod-1"]),
    )
    expect(screen.getByRole("table", { name: "Incidents by cause" })).toBeTruthy()
  })
})

describe("the filter bar's widest choices", () => {
  it("picks every process and every type again, and an emptied search searches nothing", async () => {
    const { moves } = renderIncidents({
      engines: ["prod-1"],
      causes: () => PROD_1,
      filter: { bpmnProcessId: "order", type: "failedJob", search: "charge" },
    })

    const process = await screen.findByRole("combobox", { name: "Process" })
    fireEvent.change(process, { target: { value: "" } })
    expect(moves.pick).toHaveBeenLastCalledWith({
      bpmnProcessId: undefined,
      tenantId: undefined,
      type: "failedJob",
      search: "charge",
    })
    fireEvent.change(screen.getByRole("combobox", { name: "Incident type" }), {
      target: { value: "" },
    })
    expect(moves.refine).toHaveBeenLastCalledWith({
      bpmnProcessId: "order",
      type: undefined,
      search: "charge",
    })
    fireEvent.keyDown(screen.getByRole("searchbox", { name: "Search causes" }), { key: "Escape" })
    expect(moves.refine).toHaveBeenLastCalledWith({
      bpmnProcessId: "order",
      type: "failedJob",
      search: undefined,
    })
  })

  it("says a search longer than the feed takes beside its field and searches nothing, never cut", async () => {
    const { moves } = renderIncidents({
      engines: ["prod-1"],
      causes: () => PROD_1,
      filter: { search: "charge" },
    })

    const search = await screen.findByRole("searchbox", { name: "Search causes" })
    const long = "x".repeat(257)
    fireEvent.change(search, { target: { value: long } })
    fireEvent.keyDown(search, { key: "Enter" })

    expect(moves.refine).not.toHaveBeenCalled()
    expect((search as HTMLInputElement).value).toBe(long)
    expect(search.getAttribute("aria-invalid")).toBe("true")
    expect(screen.getByText(/^A search has at most 256 characters\./).textContent).toBe(
      "A search has at most 256 characters. Shorten the text to search.",
    )
    fireEvent.change(search, { target: { value: "x".repeat(256) } })
    fireEvent.keyDown(search, { key: "Enter" })
    expect(moves.refine).toHaveBeenLastCalledWith({ search: "x".repeat(256) })
    expect(search.getAttribute("aria-invalid")).toBeNull()
  })

  it("leaves Escape to a field and to a dialog that is open, clearing no chip then", async () => {
    const { moves, container } = renderIncidents({
      engines: ["prod-1"],
      causes: () => PROD_1,
      filter: { elementId: "ghost" },
    })

    await screen.findByRole("table", { name: "Incidents by cause" })
    // An element no cause read lies at keeps its id on its chip.
    expect(container.querySelector("[data-slot=condition-chip]")?.getAttribute("title")).toBe(
      "At ghost",
    )
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Process" }), { key: "Escape" })
    const dialog = document.createElement("dialog")
    dialog.setAttribute("open", "")
    document.body.append(dialog)
    const main = container.querySelector<HTMLElement>("[data-slot=incidents-screen]")!
    fireEvent.keyDown(main, { key: "Escape" })
    dialog.remove()
    fireEvent.keyDown(main, { key: "Tab" })
    expect(moves.refine).not.toHaveBeenCalled()
  })
})

describe("the engine list the screen could not read", () => {
  it("says so in the screen's place with Try again, reading no engine", async () => {
    const { calls } = renderIncidents({
      engines: [],
      causes: () => PROD_1,
      tools: {
        engine_list_engines: {
          isError: true,
          content: [{ type: "text", text: "[unreachable] the server did not answer" }],
        },
      },
    })

    expect(await screen.findByText("The data source is unreachable")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
    expect(enginesCalled(calls, CAUSES_FEED)).toEqual([])
  })
})
