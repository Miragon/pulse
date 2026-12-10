// @vitest-environment happy-dom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { setFormatLocale } from "@miragon/pulse-ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import {
  bodyRows,
  C8_PROD,
  enginesCalled,
  head,
  list,
  NOW,
  PROD_1,
  quiet,
  renderIncidents,
  unreachable,
} from "./incidents.test-support.js"

/**
 * The incident screen over every engine (#671 S7a, the design's 2.3, 2.8 and 2.9) in its list
 * mode: each engine read in its own call, merged by the blocks, an engine that failed or was
 * refused said in its own strip (Try again where a retry may change it, reading that engine
 * alone), one still reading named, a Camunda 7 engine's incidents outside any process its notice,
 * the empty states, the element names from the diagrams, German.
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

const BY_ENGINE: Readonly<Record<string, unknown>> = {
  "prod-1": PROD_1,
  "c8-prod": C8_PROD,
  "prod-4": unreachable("prod-4"),
}

const byEngine = ({ engine }: Record<string, string>) => BY_ENGINE[engine]

const table = () => screen.findByRole("table", { name: "Incidents by cause" })

describe("the incident screen across engines", () => {
  it("lists every engine's causes under their processes, each engine read apart, its h1 Incidents", async () => {
    const { calls } = renderIncidents({ engines: ["prod-1", "c8-prod"], causes: byEngine })

    expect(await screen.findByRole("heading", { level: 1, name: "Incidents" })).toBeTruthy()
    const grouped = await table()
    await waitFor(() => expect(bodyRows(grouped)).toHaveLength(6))
    expect(bodyRows(grouped).map((row) => row.split(" | ")[0])).toEqual([
      "head: Order order · 1,212Has open incidents open incidents · 24 in the last hour",
      "charge",
      "reserve",
      expect.stringMatching(/^foot: Only the newest 728 of this process are grouped here\./),
      "head: Payment payment · 3Has open incidents open incidents",
      "card",
    ])
    expect(enginesCalled(calls, CAUSES_FEED).sort()).toEqual(["c8-prod", "prod-1"])
    // Each engine read once, with no filter: the engine alone.
    expect(calls.filter(({ name }) => name === CAUSES_FEED).map(({ args }) => args)).toEqual(
      expect.arrayContaining([{ engine: "prod-1" }, { engine: "c8-prod" }]),
    )
    expect(
      screen.getByText(
        "1,215 open incidents in 2 processes on 2 engines, all versions; 24 in the last hour. Grouped from each engine's newest incidents, ≥ where a read stopped.",
      ),
    ).toBeTruthy()
    // Across engines the Engines column says where each cause fails.
    expect([...grouped.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual([
      "Element",
      "Type",
      "Cause",
      "Engines",
      "Last hour",
      "Newest",
      "Incidents",
    ])
  })

  it("says a Camunda 7 engine's incidents outside any process in its own notice, read after its causes", async () => {
    const { calls } = renderIncidents({ engines: ["prod-1", "c8-prod"], causes: byEngine })

    expect(await screen.findByText("prod-1: 4 incidents outside any process")).toBeTruthy()
    // Only the engine whose causes named them unread, never beside its read.
    expect(enginesCalled(calls, "engine_screen_verdict_data")).toEqual(["prod-1"])
    const verdict = calls.findIndex(({ name }) => name === "engine_screen_verdict_data")
    const causes = calls.findIndex(
      ({ name, args }) => name === CAUSES_FEED && args.engine === "prod-1",
    )
    expect(verdict).toBeGreaterThan(causes)
  })

  it("names the elements from their diagrams, one read per version, the id until the name comes", async () => {
    const xml = `<definitions><process id="order"><serviceTask id="charge" name="Charge card"/></process></definitions>`
    const { calls } = renderIncidents({
      engines: ["prod-1"],
      causes: byEngine,
      tools: { engine_bpmn_xml_data: { bpmnXml: xml } },
    })

    const grouped = await table()
    await waitFor(() => expect(within(grouped).getByText("Charge card")).toBeTruthy())
    // The two causes of Order share one newest version: one diagram.
    expect(
      calls.filter(({ name }) => name === "engine_bpmn_xml_data").map(({ args }) => args),
    ).toEqual([{ engine: "prod-1", processDefinitionId: "order:3" }])
    // An element the diagram does not name keeps its id.
    expect(within(grouped).getByText("reserve")).toBeTruthy()
    // A Refresh reads the causes again, the diagram kept and its names with it.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    })
    await waitFor(() => expect(enginesCalled(calls, CAUSES_FEED)).toEqual(["prod-1", "prod-1"]))
    expect(within(await table()).getByText("Charge card")).toBeTruthy()
    expect(calls.filter(({ name }) => name === "engine_bpmn_xml_data")).toHaveLength(1)
  })
})

describe("an engine the screen could not read", () => {
  it("says a failure a retry may change in its strip with Try again, which reads that engine alone", async () => {
    let failing = true
    const { calls } = renderIncidents({
      engines: ["prod-1", "prod-4"],
      causes: (args) =>
        args.engine !== "prod-4"
          ? byEngine(args)
          : failing
            ? unreachable("prod-4")
            : quiet("prod-4"),
    })

    const strip = (await screen.findByText("prod-4 couldn't be read")).closest(
      "[data-slot=status-strip]",
    )
    expect(strip).toBeTruthy()
    await table()
    // It adds no row and no count: the sum counts on one of two engines.
    expect(screen.getByText(/on 1 of 2 engines, all versions/)).toBeTruthy()
    const before = enginesCalled(calls, CAUSES_FEED).filter((engine) => engine === "prod-1").length
    failing = false
    await act(async () => {
      fireEvent.click(within(strip as HTMLElement).getByRole("button", { name: "Try again" }))
    })
    await waitFor(() => expect(screen.queryByText("prod-4 couldn't be read")).toBeNull())
    // prod-1 was not read again.
    expect(enginesCalled(calls, CAUSES_FEED).filter((engine) => engine === "prod-1")).toHaveLength(
      before,
    )
  })

  it("says a refused profile in the server's words, reads nothing of it and offers no Try again", async () => {
    const { calls } = renderIncidents({
      engines: ["prod-1"],
      refused: ["legacy"],
      causes: byEngine,
    })

    const title = await screen.findByText("legacy couldn't be read")
    const strip = title.closest("[data-slot=status-strip]") as HTMLElement
    expect(within(strip).queryByRole("button", { name: "Try again" })).toBeNull()
    expect(enginesCalled(calls, CAUSES_FEED)).toEqual(["prod-1"])
    expect(await screen.findByText(/on 1 of 2 engines/)).toBeTruthy()
  })

  it("says no engine could be read where none answered, never that no incident is open", async () => {
    renderIncidents({ engines: ["prod-4"], causes: byEngine })

    expect(
      await screen.findByRole("heading", { level: 2, name: "No engine could be read" }),
    ).toBeTruthy()
    expect(screen.queryByText(/No open incidents/)).toBeNull()
  })

  it("names an engine still reading in a quiet line, the others' rows shown", async () => {
    renderIncidents({
      engines: ["prod-1", "prod-2"],
      causes: (args) => (args.engine === "prod-2" ? new Promise(() => {}) : byEngine(args)),
    })

    expect(await screen.findByText("Still reading prod-2.")).toBeTruthy()
    const grouped = await table()
    expect(within(grouped).getByText("charge")).toBeTruthy()
    expect(grouped.closest("[aria-busy=true]")).toBeTruthy()
  })
})

describe("the screen with nothing to show", () => {
  it("says on how many engines no incident is open, never a green healthy", async () => {
    renderIncidents({ engines: ["prod-1", "prod-2"], causes: ({ engine }) => quiet(engine) })

    expect(await screen.findByText("No open incidents on the 2 engines.")).toBeTruthy()
  })

  it("says nothing matches the filters, with Clear filters, where a search finds no cause", async () => {
    const found = list("prod-1", [head("order", { name: "Order" })], [])
    const { moves } = renderIncidents({
      engines: ["prod-1"],
      causes: () => found,
      filter: { search: "nowhere" },
    })

    expect(await screen.findByText("No open incidents match these filters.")).toBeTruthy()
    const clear = screen.getAllByRole("button", { name: "Clear filters" })
    fireEvent.click(clear[clear.length - 1])
    expect(moves.refine).toHaveBeenLastCalledWith({})
  })
})

describe("the screen in German", () => {
  it("speaks German: its title, its strips, its filters and the blocks' words", async () => {
    renderIncidents({
      engines: ["prod-1", "prod-4"],
      causes: byEngine,
      locale: "de",
    })

    expect(await screen.findByRole("heading", { level: 1, name: "Incidents" })).toBeTruthy()
    expect(await screen.findByText("prod-4 konnte nicht gelesen werden")).toBeTruthy()
    expect(await screen.findByRole("table", { name: "Incidents nach Ursache" })).toBeTruthy()
    expect(screen.getByRole("combobox", { name: "Prozess" })).toBeTruthy()
    expect(screen.getByRole("option", { name: "Alle Typen" })).toBeTruthy()
    expect(screen.getByRole("option", { name: "Fehlgeschlagener Job" })).toBeTruthy()
  })
})

describe("the filter bar", () => {
  it("offers the processes and types read, a process picked a new entry, a type the same entry", async () => {
    const { moves } = renderIncidents({ engines: ["prod-1", "c8-prod"], causes: byEngine })

    const process = await screen.findByRole("combobox", { name: "Process" })
    expect(
      within(process)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["All processes", "Order (order)", "Payment (payment)"])
    fireEvent.change(process, { target: { value: JSON.stringify(["payment", null]) } })
    expect(moves.pick).toHaveBeenLastCalledWith({ bpmnProcessId: "payment", tenantId: undefined })
    const type = screen.getByRole("combobox", { name: "Incident type" })
    expect(
      within(type)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["All types", "Failed job", "Job no retries"])
    fireEvent.change(type, { target: { value: "failedJob" } })
    expect(moves.refine).toHaveBeenLastCalledWith({ type: "failedJob" })
    expect(moves.open).not.toHaveBeenCalled()
  })

  it("shows a drill's element, message and time as chips, Escape clearing the last one", async () => {
    const { moves, container } = renderIncidents({
      engines: ["prod-1"],
      causes: byEngine,
      filter: { elementId: "charge", before: "2026-12-08T10:00:00.000Z" },
    })

    await table()
    const chips = [...container.querySelectorAll("[data-slot=condition-chip]")].map((chip) =>
      chip.getAttribute("title"),
    )
    expect(chips).toEqual(["At charge", expect.stringMatching(/^Raised before 10:00/)])
    fireEvent.keyDown(container.querySelector("[data-slot=incidents-screen]") as HTMLElement, {
      key: "Escape",
    })
    expect(moves.refine).toHaveBeenLastCalledWith({ elementId: "charge", before: undefined })
  })

  it("opens a cause with a click or Enter, a new entry at the cause's process, element, type and message", async () => {
    const { moves } = renderIncidents({ engines: ["prod-1"], causes: byEngine })

    const grouped = await table()
    const row = within(grouped).getByRole("row", { name: /^Failed job at charge in Order/ })
    expect(row.querySelector("a")?.getAttribute("href") ?? row.getAttribute("href")).toBeDefined()
    fireEvent.keyDown(row, { key: "Enter" })
    expect(moves.open).toHaveBeenLastCalledWith({
      bpmnProcessId: "order",
      elementId: "charge",
      type: "failedJob",
      signature: "charge failed",
    })
    // Show this process alone: a new entry narrowed to the process.
    fireEvent.click(within(grouped).getByRole("link", { name: "Show this process alone" }))
    expect(moves.open).toHaveBeenLastCalledWith({ bpmnProcessId: "order", tenantId: undefined })
  })
})
