// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { createTestQueryClient, type HostChrome } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
} from "../../tool-names.js"
import type { CockpitEngineInfo } from "../../view-models.js"
import { CLUSTER_INSTANCE } from "../cluster-instance.test-support.js"
import { CLUSTER_PROCESS } from "../cluster-process.test-support.js"
import {
  boot,
  BOARDS_ONLY_TITLE,
  ENGINES,
  FULLSCREEN,
  INLINE,
  ON_BOARDS,
  renderCockpitOn,
  rowLabels,
  selectEngine,
} from "./app.test-support.js"

/**
 * The gate goes per section (#767, slices C1, C2, C4 and C5): a Camunda 8 cluster renders the
 * routes whose mark serves its dialect (its overview, its incidents, its process, an instance and
 * its history) and shows the one state
 * (`BoardsOnlyEngineGate`) on a route whose mark does not, the view's bar and title kept and the
 * page's one h1. The engine keeps its sections and its stack's crumbs there (C1's open point, which
 * C2 decides): a drill from its overview into its process reads the process, and a drill from there
 * into a view no route of it reads yet (`UNSERVED_DRILL`) shows the state under the crumbs of the
 * way there, the head's Overview and Incidents beside it, so the way back is a crumb or a tab as on
 * every route. The landing's row reads its health and opens it; the cross-engine view still leaves
 * it out, since not every route reads it (`readsWhole`: its jobs).
 */

let queryClient = createTestQueryClient()
afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

const ENGINES_C8: CockpitEngineInfo[] = [...ENGINES, ON_BOARDS]
/** The cluster's overview lists the process `order`, which a row opens, and its process answers. */
const LIST = {
  engines: ENGINES_C8,
  deployed: { "orders-c8": ["order"] },
  process: CLUSTER_PROCESS,
}

/**
 * A drill from the cluster's process into a view no route of a cluster reads yet: its running
 * instances, the button and the crumb that name it.
 */
const UNSERVED_DRILL = { button: "View running instances", crumb: "Instances" }
const CHROME: HostChrome = { menu: <button type="button" aria-label="Menu" /> }

const gate = () => document.querySelector<HTMLElement>("[data-slot='boards-only-engine']")
const h1s = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)
const readsOf = (reads: (feed: string) => unknown[], feed: string) =>
  reads(feed).filter((args) => (args as { engine?: unknown }).engine === "orders-c8")
const sectionWords = () =>
  within(screen.getByRole("navigation", { name: "Cockpit sections" }))
    .getAllByRole("button")
    .map((tab) => tab.textContent)

/** Opens the cluster's overview, drills into the process its table lists and on to its runs. */
async function drillPastProcess() {
  const row = await screen.findByRole("row", { name: /^Process order/ })
  fireEvent.click(row)
  // Its process reads it (#767 C4): the view, never the gate.
  fireEvent.click(await screen.findByRole("button", { name: UNSERVED_DRILL.button }))
  await waitFor(() => expect(gate()).not.toBeNull())
}

describe("the gate per section on a Camunda 8 cluster", () => {
  it("renders the overview its mark serves: its reads, its title, the head's two sections", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
    expect(gate()).toBeNull()
    expect(h1s()).toHaveLength(1)
    await waitFor(() => expect(readsOf(reads, ENGINE_COCKPIT_OVERVIEW_DATA)).not.toEqual([]))
    expect(readsOf(reads, ENGINE_HEALTH_DATA)).not.toEqual([])
    expect(sectionWords()).toEqual(["Overview", "Incidents"])
  })

  it("a drill into its process reads it, its title and crumbs kept, the gate gone", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    fireEvent.click(await screen.findByRole("row", { name: /^Process order/ }))
    expect(await screen.findByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeTruthy()
    expect(gate()).toBeNull()
    expect(rowLabels()).toEqual(["All engines", "Overview", "order"])
    expect(sectionWords()).toEqual(["Overview", "Incidents"])
    expect(readsOf(reads, ENGINE_PROCESS_INCIDENTS_DATA)).toEqual([
      expect.objectContaining({ processDefinitionKey: "order" }),
    ])
  })

  // An instance's View process opens the process, which reads a cluster since C4 (#767 C5).
  it("an instance's View process opens its process: its read, the gate gone", async () => {
    const instance = { ...CLUSTER_INSTANCE, engineId: "orders-c8" }
    const view = { section: "instance-detail", processInstanceId: instance.instance.id } as const
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8, view, instance), {
      ...LIST,
      instance,
    })
    fireEvent.click(await screen.findByRole("button", { name: "View process" }))
    expect(await screen.findByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeTruthy()
    expect(gate()).toBeNull()
    expect(readsOf(reads, ENGINE_PROCESS_INCIDENTS_DATA)).toEqual([
      expect.objectContaining({ processDefinitionKey: instance.definitionKey }),
    ])
  })

  it("a drill on into a view it does not read keeps the stack's crumbs and the sections: the way back is a crumb", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    await drillPastProcess()
    expect(h1s()).toEqual([BOARDS_ONLY_TITLE])
    expect(rowLabels()).toEqual(["All engines", "Overview", "order", UNSERVED_DRILL.crumb])
    expect(sectionWords()).toEqual(["Overview", "Incidents"])
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText("Overview"),
    )
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
    expect(readsOf(reads, ENGINE_JOBS_DATA)).toEqual([])
  })

  it("inline, the drill's trail takes the head's row with its crumbs", async () => {
    renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST, INLINE)
    await drillPastProcess()
    const head = document.querySelector<HTMLElement>("[data-slot='cockpit-head']")!
    const trail = within(head).getByRole("navigation", { name: "Breadcrumb" })
    expect(
      within(trail)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["All engines", "Overview", "order"])
    expect(within(trail).getByText(UNSERVED_DRILL.crumb).getAttribute("aria-current")).toBe("page")
  })

  it("shows the one state on a route its mark does not serve, the engine's bar kept, one h1", async () => {
    const { reads } = renderCockpitOn(
      queryClient,
      boot("orders-c8", ENGINES_C8, { section: "jobs" }),
      LIST,
    )
    await waitFor(() => expect(gate()).not.toBeNull())
    expect(h1s()).toEqual([BOARDS_ONLY_TITLE])
    // The head keeps the engine switch and the sections that read it, none of them current.
    expect(screen.getByLabelText<HTMLSelectElement>("Selected engine").value).toBe("orders-c8")
    expect(sectionWords()).toEqual(["Overview", "Incidents"])
    expect(rowLabels()).toEqual(["All engines", "Jobs"])
    expect(readsOf(reads, ENGINE_JOBS_DATA)).toEqual([])
  })

  it("on a page with chrome: the bar holds the engine's name as the h1, the state's title under it", async () => {
    renderCockpitOn(
      queryClient,
      boot("orders-c8", ENGINES_C8, { section: "jobs" }),
      LIST,
      FULLSCREEN,
      { startPage: "/app", chrome: CHROME },
    )
    expect(await screen.findByRole("heading", { level: 2, name: BOARDS_ONLY_TITLE })).toBeTruthy()
    expect(h1s()).toEqual(["orders-c8"])
  })

  it("an engine switch keeps the section: the gate where it is not served, a tab back to one that is", async () => {
    renderCockpitOn(queryClient, boot("prod-a", ENGINES_C8, { section: "jobs" }), LIST)
    await screen.findByRole("heading", { level: 1, name: "prod-a · Jobs" })
    selectEngine("orders-c8")
    await waitFor(() => expect(gate()).not.toBeNull())
    fireEvent.click(screen.getByRole("button", { name: "Incidents" }))
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Incidents" }),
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
