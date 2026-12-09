// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { setFormatLocale } from "@miragon/pulse-ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import {
  C8_PROD,
  enginesCalled,
  NOW,
  PROD_1,
  quiet,
  renderIncidents,
  unreachable,
} from "./incidents.test-support.js"

/**
 * The incident screen narrowed to one engine (#671 S7b, the design's 2.1, 2.5 and 2.8), at the
 * engine's incidents: it reads that engine alone and names it in its bar, its rows keep the scope
 * they were clicked in, its filter bar offers the Engine filter (All engines, then each engine
 * whose navigation opens Incidents, in the navigation's order) and moves to the engine picked, its
 * engine's failure is its one state under the bar.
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

const BY_ENGINE: Readonly<Record<string, unknown>> = { "prod-1": PROD_1, "c8-prod": C8_PROD }

const byEngine = ({ engine }: Record<string, string>) => BY_ENGINE[engine] ?? quiet(engine)

const table = () => screen.findByRole("table", { name: "Incidents by cause" })

/** The engine list of a server with environments, a dialect the page has no screen of, a refusal. */
const LIST = {
  engines: [
    { id: "prod-1", environment: "prod", dialect: "c7" },
    { id: "c8-prod", environment: "dev", dialect: "c8" },
    { id: "future", environment: "dev", dialect: "c9" },
    { id: "prod-2", environment: "prod", dialect: "c7" },
  ],
  refused: [{ id: "legacy", environment: "prod", reason: "Its secret is not set." }],
}

describe("the incident screen narrowed to an engine", () => {
  it("reads that engine alone, its h1 naming the engine's incidents, a cause's the engine its fact", async () => {
    const { calls } = renderIncidents({
      engines: ["prod-1", "c8-prod"],
      engine: "prod-1",
      causes: byEngine,
    })

    const title = await screen.findByRole("heading", { level: 1, name: "prod-1 · Incidents" })
    await table()
    expect(enginesCalled(calls, CAUSES_FEED)).toEqual(["prod-1"])
    // One engine in view: no column names the engines.
    expect(screen.queryByRole("columnheader", { name: "Engines" })).toBeNull()
    expect(title.closest("[data-slot=view-bar]")?.textContent).not.toMatch(/prod-1.*prod-1/)
    cleanup()

    const filter = { elementId: "charge", type: "failedJob", signature: "charge failed" }
    const { container } = renderIncidents({
      engines: ["prod-1"],
      engine: "prod-1",
      filter,
      causes: () => ({ ...PROD_1, filter, cause: { atElement: null, rows: [], next: null } }),
    })
    expect(await screen.findByRole("heading", { level: 1, name: "charge" })).toBeTruthy()
    const bar = container.querySelector<HTMLElement>("[data-slot=view-bar]")!
    expect(within(bar).getByText("prod-1")).toBeTruthy()
  })

  it("keeps a row's scope: a cause and a process alone open at the engine's address", async () => {
    const { moves } = renderIncidents({ engines: ["prod-1"], engine: "prod-1", causes: byEngine })

    const grouped = await table()
    const [row] = within(grouped).getAllByRole("row", { name: /^Failed job at charge/ })
    expect(row?.getAttribute("data-href")).toBe(
      "/app/engines/prod-1/incidents?process=order&element=charge&type=failedJob&signature=charge+failed",
    )
    const alone = within(grouped).getByRole("link", { name: "Show this process alone" })
    expect(alone.getAttribute("href")).toBe("/app/engines/prod-1/incidents?process=order")
    fireEvent.keyDown(row, { key: "Enter" })
    expect(moves.open).toHaveBeenLastCalledWith({
      bpmnProcessId: "order",
      elementId: "charge",
      type: "failedJob",
      signature: "charge failed",
    })
  })

  it("says while it reads that it reads the engine, and leaves the engine's failure to its strip", async () => {
    let answer: (value: unknown) => void = () => undefined
    const pending = new Promise((resolve) => {
      answer = resolve
    })
    renderIncidents({ engines: ["prod-4"], engine: "prod-4", causes: () => pending })

    expect(await screen.findByText("Reading the open incidents of prod-4…")).toBeTruthy()
    answer(unreachable("prod-4"))

    expect(await screen.findByText("prod-4 couldn't be read")).toBeTruthy()
    await waitFor(() => expect(screen.queryByText(/Reading the open incidents/)).toBeNull())
    expect(screen.queryByText("No engine could be read")).toBeNull()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })
})

describe("the Engine filter", () => {
  /** The filter bar's Engine select. */
  const engineSelect = async () =>
    within(
      await screen.findByRole("group", { name: "Filter the incidents" }),
    ).getByRole<HTMLSelectElement>("combobox", { name: "Engine" })

  it("offers every engine whose navigation opens Incidents, in the navigation's order", async () => {
    renderIncidents({
      engines: [],
      causes: byEngine,
      tools: { engine_list_engines: LIST },
    })

    const select = await engineSelect()
    expect([...select.options].map(({ value, text }) => [value, text])).toEqual([
      ["", "All engines"],
      ["prod-1", "prod-1"],
      ["prod-2", "prod-2"],
      ["c8-prod", "c8-prod"],
    ])
    expect(select.value).toBe("")
  })

  it("moves to the engine picked with the filter as it is, and back to every engine", async () => {
    const filter = { type: "failedJob", search: "charge" }
    const { moves } = renderIncidents({
      engines: [],
      engine: "prod-1",
      filter,
      causes: byEngine,
      tools: { engine_list_engines: LIST },
    })

    const select = await engineSelect()
    expect(select.value).toBe("prod-1")
    fireEvent.change(select, { target: { value: "c8-prod" } })
    expect(moves.scope).toHaveBeenLastCalledWith(filter, "c8-prod")
    fireEvent.change(select, { target: { value: "" } })
    expect(moves.scope).toHaveBeenLastCalledWith(filter, undefined)
    // Clear filters clears every filter but the engine.
    const bar = screen.getByRole("group", { name: "Filter the incidents" })
    fireEvent.click(within(bar).getByRole("button", { name: "Clear filters" }))
    expect(moves.refine).toHaveBeenLastCalledWith({})
    expect(moves.scope).toHaveBeenCalledTimes(2)
  })
})

describe("the bar's web app", () => {
  const ENGINE_SCREEN = "engine_screen_processes_data"
  const WEB_APP = {
    url: "https://prod-1.example/camunda/app/cockpit/default/",
    vendor: "CIB seven",
  }

  it("names the engine's own web app narrowed to one, once its causes answered, from the engine screen's read", async () => {
    const { calls } = renderIncidents({
      engines: ["prod-1", "c8-prod"],
      engine: "prod-1",
      causes: byEngine,
      tools: { [ENGINE_SCREEN]: { webApp: WEB_APP } },
    })

    const title = await screen.findByRole("heading", { level: 1, name: "prod-1 · Incidents" })
    const bar = title.closest<HTMLElement>("[data-slot=view-bar]")!
    const link = await within(bar).findByRole("link", { name: /Open in CIB seven/ })
    expect(link.getAttribute("href")).toBe(WEB_APP.url)
    // Its order in the bar: Refresh, Copy link, then the engine's web app.
    const actions = [...bar.querySelectorAll("button, a")].map((action) => action.textContent)
    expect(actions.slice(-3)).toEqual(["Refresh", "Copy link", "Open in CIB seven"])
    // After the engine's causes, never beside them; one read of that engine alone.
    expect(calls.map(({ name }) => name).filter((name) => name !== "engine_bpmn_xml_data")).toEqual(
      ["engine_list_engines", CAUSES_FEED, "engine_screen_verdict_data", ENGINE_SCREEN],
    )
    expect(enginesCalled(calls, ENGINE_SCREEN)).toEqual(["prod-1"])
  })

  it("is none across engines, for an engine that could not be read, and where its profile names none", async () => {
    const across = renderIncidents({
      engines: ["prod-1", "c8-prod"],
      causes: byEngine,
      tools: { [ENGINE_SCREEN]: { webApp: WEB_APP } },
    })
    await table()
    expect(enginesCalled(across.calls, ENGINE_SCREEN)).toEqual([])
    expect(screen.queryByRole("link", { name: /Open in/ })).toBeNull()
    cleanup()

    const failed = renderIncidents({
      engines: ["prod-4"],
      engine: "prod-4",
      causes: () => unreachable("prod-4"),
      tools: { [ENGINE_SCREEN]: { webApp: WEB_APP } },
    })
    expect(await screen.findByText("prod-4 couldn't be read")).toBeTruthy()
    expect(enginesCalled(failed.calls, ENGINE_SCREEN)).toEqual([])
    cleanup()

    const none = renderIncidents({
      engines: ["c8-prod"],
      engine: "c8-prod",
      causes: byEngine,
      tools: { [ENGINE_SCREEN]: { webApp: null } },
    })
    await table()
    await waitFor(() => expect(enginesCalled(none.calls, ENGINE_SCREEN)).toEqual(["c8-prod"]))
    expect(screen.queryByRole("link", { name: /Open in/ })).toBeNull()
  })
})
