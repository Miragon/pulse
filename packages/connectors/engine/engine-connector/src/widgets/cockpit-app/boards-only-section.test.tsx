// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { createTestQueryClient, type HostChrome } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENT_DETAIL_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_PROCESS_INSTANCES_DATA,
} from "../../tool-names.js"
import type { CockpitEngineInfo, ProcessInstancesData } from "../../view-models.js"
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
 * The gate goes per section (#767, slices C1 to C5 and C7, #841 J4): a Camunda 8 cluster renders
 * the routes whose mark serves its dialect (its overview, its incidents, a cause, its process, its
 * instance list, an instance, its history and its jobs) and shows the one state
 * (`BoardsOnlyEngineGate`) on a route whose mark does not (an incident's view, which a cluster
 * opens at its instance, so only a start no server sends reaches it), the view's bar and title
 * kept and the page's one h1. The engine keeps its sections and its stack's crumbs (C1's open
 * point, which C2 decides): a drill from its overview into its process reads the process, from
 * there into its running instances reads them (C3) and into its jobs without retries reads those
 * (J4), and a row of its instances opens its instance (C5), its process the process (C4). The
 * head's Overview, Incidents and Jobs stand beside every route, so the way back is a crumb or a tab
 * as on every route. The landing's row reads its health and opens it; the cross-engine view still
 * leaves it out, since not every route reads it (`readsWhole`: its incident view).
 */

let queryClient = createTestQueryClient()
afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

const ENGINES_C8: CockpitEngineInfo[] = [...ENGINES, ON_BOARDS]

/** The cluster's running instances of `order`, as its list's feed answers: DSP-3001 alone. */
const INSTANCES: ProcessInstancesData = {
  processDefinitionKey: "order",
  processDefinitionName: "Order fulfillment",
  namesDefinitionId: "order:1:order",
  totalCount: 1,
  returnedCount: 1,
  allCount: 1,
  withIncidentCount: 1,
  suspendedCount: null,
  next: null,
  instances: [
    {
      id: CLUSTER_INSTANCE.instance.id,
      businessKey: "DSP-3001",
      processDefinitionKey: "order",
      processDefinitionName: "Order fulfillment",
      version: 2,
      suspended: false,
      hasIncident: true,
      startTime: "2026-11-30T08:00:00.000Z",
    },
  ],
  filters: {},
  fetchedAt: "2026-11-30T10:00:00.000Z",
  engineId: "orders-c8",
}

/**
 * The cluster's overview lists the process `order`, which a row opens; its process, its running
 * instances and its instance answer.
 */
const LIST = {
  engines: ENGINES_C8,
  deployed: { "orders-c8": ["order"] },
  process: CLUSTER_PROCESS,
  instances: INSTANCES,
  instance: { ...CLUSTER_INSTANCE, engineId: "orders-c8" },
}

/**
 * A cluster's process counts no jobs without retries yet (J5 of #841), so their cell opens nothing.
 * These cases plant a process answer that counts them, as a Camunda 7 engine's does, whose cell then
 * drills into the jobs, which read a cluster since J4: the drill's button and its crumb.
 */
const COUNTED = { ...LIST, process: { ...CLUSTER_PROCESS, failedJobs: 2 } }
const JOBS_DRILL = { button: /^Jobs without retries/, crumb: "Jobs" }
/** A route no mark of a cluster serves: its incident view, which it opens at its instance. */
const UNSERVED = { section: "incident-detail", incidentId: "i-1" } as const
const CHROME: HostChrome = { menu: <button type="button" aria-label="Menu" /> }

const gate = () => document.querySelector<HTMLElement>("[data-slot='boards-only-engine']")
const h1s = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)
const readsOf = (reads: (feed: string) => unknown[], feed: string) =>
  reads(feed).filter((args) => (args as { engine?: unknown }).engine === "orders-c8")
const sectionWords = () =>
  within(screen.getByRole("navigation", { name: "Cockpit sections" }))
    .getAllByRole("button")
    .map((tab) => tab.textContent)

/** Opens the cluster's overview, drills into the process its table lists and on to its jobs. */
async function drillPastProcess() {
  const row = await screen.findByRole("row", { name: /^Process order/ })
  fireEvent.click(row)
  // Its process reads it (#767 C4): the view, never the gate.
  fireEvent.click(await screen.findByRole("button", { name: JOBS_DRILL.button }))
  // Its jobs read it (#841 J4): the view, never the gate.
  await screen.findByRole("radiogroup", { name: "Show jobs" })
}

describe("the gate per section on a Camunda 8 cluster", () => {
  it("renders the overview its mark serves: its reads, its title, the head's three sections", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
    expect(gate()).toBeNull()
    expect(h1s()).toHaveLength(1)
    await waitFor(() => expect(readsOf(reads, ENGINE_COCKPIT_OVERVIEW_DATA)).not.toEqual([]))
    expect(readsOf(reads, ENGINE_HEALTH_DATA)).not.toEqual([])
    expect(sectionWords()).toEqual(["Overview", "Incidents", "Jobs"])
  })

  it("a drill into its process reads it, its title and crumbs kept, the gate gone", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    fireEvent.click(await screen.findByRole("row", { name: /^Process order/ }))
    expect(await screen.findByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeTruthy()
    expect(gate()).toBeNull()
    expect(rowLabels()).toEqual(["All engines", "Overview", "order"])
    expect(sectionWords()).toEqual(["Overview", "Incidents", "Jobs"])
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

  // Its running instances read it since C3 (#767): the drill opens them, never the gate.
  it("a drill from its process into its running instances reads them, its crumbs kept, the gate gone", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), LIST)
    fireEvent.click(await screen.findByRole("row", { name: /^Process order/ }))
    fireEvent.click(await screen.findByRole("button", { name: "View running instances" }))
    await waitFor(() =>
      expect(readsOf(reads, ENGINE_PROCESS_INSTANCES_DATA)).toEqual([
        expect.objectContaining({ processDefinitionKey: "order" }),
      ]),
    )
    expect(await screen.findByRole("row", { name: /^Instance DSP-3001/ })).toBeTruthy()
    expect(gate()).toBeNull()
    expect(rowLabels()).toEqual(["All engines", "Overview", "order", "Instances"])
    expect(sectionWords()).toEqual(["Overview", "Incidents", "Jobs"])
  })

  // A row of its instance list opens its instance, which reads it since C5 (#767 C3).
  it("a row of its instance list opens its instance: its read, the gate gone", async () => {
    const view = { section: "process-instances", processDefinitionKey: "order" } as const
    const { reads } = renderCockpitOn(
      queryClient,
      boot("orders-c8", ENGINES_C8, view, INSTANCES),
      LIST,
    )
    fireEvent.click(await screen.findByRole("row", { name: /^Instance DSP-3001/ }))
    expect(await screen.findByRole("heading", { level: 1, name: /DSP-3001/ })).toBeTruthy()
    expect(gate()).toBeNull()
    expect(readsOf(reads, ENGINE_INSTANCE_DETAIL_DATA)).toEqual([
      expect.objectContaining({ processInstanceId: CLUSTER_INSTANCE.instance.id }),
    ])
  })

  // The whole cluster's list names each row's process, which reads it since C4 (#767 C3).
  it("a row's process in its whole list opens the cluster's process: its read, the gate gone", async () => {
    const whole = { ...INSTANCES, processDefinitionKey: null, processDefinitionName: null }
    const { reads } = renderCockpitOn(
      queryClient,
      boot("orders-c8", ENGINES_C8, { section: "process-instances" }, whole),
      LIST,
    )
    const row = await screen.findByRole("row", { name: /^Instance DSP-3001/ })
    fireEvent.click(within(row).getByRole("button", { name: /^Order fulfillment/ }))
    expect(await screen.findByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeTruthy()
    expect(gate()).toBeNull()
    expect(readsOf(reads, ENGINE_PROCESS_INCIDENTS_DATA)).toEqual([
      expect.objectContaining({ processDefinitionKey: "order" }),
    ])
  })

  it("a drill from its process into its jobs without retries reads them, its crumbs kept, the gate gone", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), COUNTED)
    await drillPastProcess()
    expect(gate()).toBeNull()
    expect(h1s()).toEqual(["orders-c8 · Jobs"])
    expect(rowLabels()).toEqual(["All engines", "Overview", "order", JOBS_DRILL.crumb])
    expect(sectionWords()).toEqual(["Overview", "Incidents", "Jobs"])
    expect(readsOf(reads, ENGINE_JOBS_DATA)).toEqual([
      expect.objectContaining({ processDefinitionKey: "order", failedOnly: true }),
    ])
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText("Overview"),
    )
    expect(
      await screen.findByRole("heading", { level: 1, name: "orders-c8 · Overview" }),
    ).toBeTruthy()
  })

  it("inline, the drill's trail takes the head's row with its crumbs", async () => {
    renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8), COUNTED, INLINE)
    await drillPastProcess()
    const head = document.querySelector<HTMLElement>("[data-slot='cockpit-head']")!
    const trail = within(head).getByRole("navigation", { name: "Breadcrumb" })
    expect(
      within(trail)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["All engines", "Overview", "order"])
    expect(within(trail).getByText(JOBS_DRILL.crumb).getAttribute("aria-current")).toBe("page")
  })

  it("shows the one state on a route its mark does not serve, the engine's bar kept, one h1", async () => {
    const { reads } = renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8, UNSERVED), LIST)
    await waitFor(() => expect(gate()).not.toBeNull())
    expect(h1s()).toEqual([BOARDS_ONLY_TITLE])
    // The head keeps the engine switch and the sections that read it, none of them current.
    expect(screen.getByLabelText<HTMLSelectElement>("Selected engine").value).toBe("orders-c8")
    expect(sectionWords()).toEqual(["Overview", "Incidents", "Jobs"])
    expect(rowLabels()).toEqual(["All engines", "Incidents", "Incident i-1"])
    expect(readsOf(reads, ENGINE_INCIDENT_DETAIL_DATA)).toEqual([])
  })

  it("on a page with chrome: the bar holds the engine's name as the h1, the state's title under it", async () => {
    renderCockpitOn(queryClient, boot("orders-c8", ENGINES_C8, UNSERVED), LIST, FULLSCREEN, {
      startPage: "/app",
      chrome: CHROME,
    })
    expect(await screen.findByRole("heading", { level: 2, name: BOARDS_ONLY_TITLE })).toBeTruthy()
    expect(h1s()).toEqual(["orders-c8"])
  })

  it("an engine switch keeps the section: the cluster's jobs read it, the gate gone", async () => {
    const { reads } = renderCockpitOn(
      queryClient,
      boot("prod-a", ENGINES_C8, { section: "jobs" }),
      LIST,
    )
    await screen.findByRole("heading", { level: 1, name: "prod-a · Jobs" })
    selectEngine("orders-c8")
    expect(await screen.findByRole("heading", { level: 1, name: "orders-c8 · Jobs" })).toBeTruthy()
    expect(gate()).toBeNull()
    await waitFor(() => expect(readsOf(reads, ENGINE_JOBS_DATA)).not.toEqual([]))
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
