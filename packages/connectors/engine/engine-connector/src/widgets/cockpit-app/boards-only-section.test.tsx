// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { createTestQueryClient, type HostChrome } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_JOBS_DATA,
} from "../../tool-names.js"
import type { CockpitEngineInfo, CockpitSection, EngineDialect } from "../../view-models.js"
import type * as Dialects from "../../view-models.dialects.js"
import {
  boot,
  BOARDS_ONLY_TITLE,
  ENGINES,
  FULLSCREEN,
  ON_BOARDS,
  renderCockpitOn,
  selectEngine,
} from "./app.test-support.js"

/**
 * The gate goes per section (#767, slice C1): an engine of another dialect renders a route whose
 * mark serves its dialect, and shows the one state (`BoardsOnlyEngineGate`) on a route whose
 * mark does not, the view's bar and title kept and the page's one h1. No route serves Camunda 8
 * yet (boards-only-engine.test.tsx holds today's table), so this file plants the overview's mark
 * as the slice that serves a cluster's overview will (C2): the landing's row reads its health and
 * opens it, every other route keeps the state, and the cross-engine view still leaves the engine
 * out, since not every route reads it (`readsWhole`).
 */

vi.mock("../../view-models.dialects.js", async (importOriginal) => {
  const real = await importOriginal<typeof Dialects>()
  const planted = { ...real.ROUTE_DIALECTS, overview: real.EVERY_DIALECT }
  return {
    ...real,
    ROUTE_DIALECTS: planted,
    routeServes: (section: CockpitSection, dialect: EngineDialect | undefined) =>
      planted[section].includes(dialect ?? "c7"),
  }
})

let queryClient = createTestQueryClient()
afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

const ENGINES_C8: CockpitEngineInfo[] = [...ENGINES, ON_BOARDS]
const LIST = { engines: ENGINES_C8 }
const CHROME: HostChrome = { menu: <button type="button" aria-label="Menu" /> }

const gate = () => document.querySelector<HTMLElement>("[data-slot='boards-only-engine']")
const h1s = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)
const readsOf = (reads: (feed: string) => unknown[], feed: string) =>
  reads(feed).filter((args) => (args as { engine?: unknown }).engine === "orders-c8")

describe("the gate per section, the overview serving Camunda 8 (planted)", () => {
  it("renders the overview its mark serves: its reads, its title, the head's one section", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
    expect(gate()).toBeNull()
    expect(h1s()).toHaveLength(1)
    await waitFor(() => expect(readsOf(reads, ENGINE_COCKPIT_OVERVIEW_DATA)).not.toEqual([]))
    expect(readsOf(reads, ENGINE_HEALTH_DATA)).not.toEqual([])
    const sections = screen.getByRole("navigation", { name: "Cockpit sections" })
    expect(within(sections).getByRole("button", { name: "Overview" })).toBeTruthy()
    expect(within(sections).queryByRole("button", { name: "Incidents" })).toBeNull()
    expect(within(sections).queryByRole("button", { name: "Jobs" })).toBeNull()
  })

  it("shows the one state on a route its mark does not serve, the engine's bar kept, one h1", async () => {
    const { reads } = renderCockpitOn(
      queryClient,
      boot("orders-c8", ENGINES_C8, { section: "jobs" }),
      LIST,
    )
    await waitFor(() => expect(gate()).not.toBeNull())
    expect(h1s()).toEqual([BOARDS_ONLY_TITLE])
    // The head keeps the engine switch, and its trail names the engine, never a view it has not.
    expect(screen.getByLabelText<HTMLSelectElement>("Selected engine").value).toBe("orders-c8")
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" })
    expect(within(trail).getByText("orders-c8").getAttribute("aria-current")).toBe("page")
    expect(readsOf(reads, ENGINE_JOBS_DATA)).toEqual([])
  })

  it("on a page with chrome: the bar holds the engine's name as the h1, the state's title under it", async () => {
    renderCockpitOn(
      queryClient,
      boot("orders-c8", ENGINES_C8, { section: "jobs" }),
      LIST,
      FULLSCREEN,
      {
        startPage: "/app",
        chrome: CHROME,
      },
    )
    expect(await screen.findByRole("heading", { level: 2, name: BOARDS_ONLY_TITLE })).toBeTruthy()
    expect(h1s()).toEqual(["orders-c8"])
  })

  it("an engine switch keeps the section: the gate where it is not served, the route where it is", async () => {
    renderCockpitOn(queryClient, boot("prod-a", ENGINES_C8, { section: "jobs" }), LIST)
    await screen.findByRole("heading", { level: 1, name: "prod-a · Jobs" })
    selectEngine("orders-c8")
    await waitFor(() => expect(gate()).not.toBeNull())
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("button", {
        name: "All engines",
      }),
    )
    fireEvent.click(await screen.findByRole("button", { name: /^orders-c8\b/ }))
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
    expect(gate()).toBeNull()
  })

  it("its landing row reads the overview's health, and the cross-engine view leaves it out", async () => {
    const { reads } = renderCockpitOn(queryClient, boot(null, ENGINES_C8), LIST)
    const row = await screen.findByRole("button", { name: /^orders-c8\b/ })
    expect(row.dataset.status).not.toBe("boardsOnly")
    await waitFor(() => expect(readsOf(reads, ENGINE_HEALTH_DATA)).not.toEqual([]))
    fireEvent.click(screen.getByRole("button", { name: "Cross-engine overview" }))
    expect(await screen.findByText("2 engines · prod-a, prod-b")).toBeTruthy()
  })
})
