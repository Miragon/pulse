// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { ProcessDefinitionsTable } from "./cockpit-dashboard/definitions-table.js"
import { EngineHealthVerdict } from "./engine-health.js"
import { DEGRADED } from "./engine-health.test-support.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"
import { NavProvider, type NavIntent } from "./navigation.js"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { CockpitDashboardData, EngineHealthData } from "../view-models.js"

/**
 * The cockpit's overview of a Camunda 8 cluster (#767, slice C2), rendered: a count the cluster
 * stopped counting shows as a lower bound (`≥ n`), its jobs without retries too (#841 J5) and as
 * unknown ("—") where their count failed, a cluster that
 * lists no process to the server no verdict but why; a cause opens its cause view, which reads a
 * cluster since C7, and a cause's hand-off explains, never plans a fix on the read-only engine.
 */

let queryClient = createTestQueryClient()
afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

/** The deployment's gate as on a server of clusters alone: no write feed, so nothing writes. */
let tools: Record<string, unknown>
beforeAll(async () => {
  tools = { [ENGINE_WIDGET_ACTIONS_DATA]: await widgetActionsFeedFor("read-only") }
})

/** A cluster's health: lower bounds, no verdict where `status` is null, a cause in a tenant. */
const CLUSTER: EngineHealthData = {
  ...DEGRADED,
  status: "critical",
  statusRule: "From the cluster's open incidents as exported.",
  summary: {
    ...DEGRADED.summary,
    totalIncidents: 10_001,
    atLeast: ["totalIncidents", "started24h"],
    lastHourIncidents: null,
    affectedActivities: null,
    started24h: 10_000,
    completed24h: 12,
    historyRecorded: null,
  },
  clusters: [
    {
      ...DEGRADED.clusters[0],
      id: "chargePayment::JOB_NO_RETRIES::card declined",
      activityId: "chargePayment",
      incidentType: "JOB_NO_RETRIES",
      incidentCount: null,
      scannedIncidentCount: 1_000,
      processDefinitionKeys: ["pulse-order"],
      processes: [{ processDefinitionKey: "pulse-order", tenantId: "north" }],
      processDefinitionName: "Order fulfillment",
    },
  ],
  engineId: "c8",
}

const DEFINITIONS: CockpitDashboardData = {
  summary: {
    totalDefinitions: 1,
    totalRunningInstances: 3,
    totalFailedJobs: null,
    totalIncidents: 10_000,
    totalIncidentsAtLeast: true,
  },
  definitions: [
    {
      id: "2251799813685249",
      key: "pulse-order",
      name: "Order fulfillment",
      latestVersion: 2,
      instances: 3,
      failedJobs: null,
      incidents: null,
      incidentCount: 10_000,
      incidentCountAtLeast: true,
    },
  ],
  engineId: "c8",
}

function renderOn(node: React.ReactNode, go = vi.fn<(intent: NavIntent) => void>()) {
  render(
    <TestViewHost tools={tools} client={queryClient}>
      <NavProvider value={go}>{node}</NavProvider>
    </TestViewHost>,
  )
  return go
}

describe("the overview of a Camunda 8 cluster", { timeout: 15_000 }, () => {
  it("shows its lower bounds as such and its unknowns as dashes", () => {
    renderOn(<EngineHealthVerdict data={CLUSTER} engine="c8" dialect="c8" />)
    expect(screen.getByText("≥ 10,001")).toBeTruthy()
    expect(screen.getByText("≥ 10,000 · 12")).toBeTruthy()
    expect(
      within(screen.getByRole("row", { name: "Failures at chargePayment" })).getByText("≥ 1,000"),
    ).toBeTruthy()
  })

  it("opens a cause at its cause view, which reads a cluster (#767 C7), its scope whole", () => {
    const go = renderOn(<EngineHealthVerdict data={CLUSTER} engine="c8" dialect="c8" />)
    fireEvent.click(
      within(screen.getByRole("row", { name: "Failures at chargePayment" })).getByText(
        "chargePayment",
      ),
    )
    expect(go).toHaveBeenCalledWith({
      type: "cluster-detail",
      activityId: "chargePayment",
      incidentType: "JOB_NO_RETRIES",
      messageSignature: "connection timeout to wms",
    })
  })

  it("explains a cause in the chat, never plans a fix on the read-only engine", async () => {
    renderOn(<EngineHealthVerdict data={CLUSTER} engine="c8" dialect="c8" />)
    const row = screen.getByRole("row", { name: "Failures at chargePayment" })
    expect(await within(row).findByRole("button", { name: /^Explain/ })).toBeTruthy()
    expect(within(row).queryByRole("button", { name: /^Plan/ })).toBeNull()
  })

  it("shows no verdict where the cluster lists no process, and says why", () => {
    renderOn(<EngineHealthVerdict data={{ ...CLUSTER, status: null }} engine="c8" dialect="c8" />)
    expect(
      screen.getByText("No process to judge: none deployed, or Pulse may not read them"),
    ).toBeTruthy()
    for (const verdict of ["Critical", "Degraded", "Stable", "Empty"]) {
      expect(screen.queryByText(verdict), verdict).toBeNull()
    }
  })

  it("its processes table: jobs without retries unknown where unread, incidents a lower bound", () => {
    renderOn(<ProcessDefinitionsTable data={DEFINITIONS} engine="c8" />)
    const row = screen.getByRole("row", { name: /^Process Order fulfillment/ })
    expect(within(row).getByText("—")).toBeTruthy()
    expect(within(row).getByText("≥ 10,000")).toBeTruthy()
  })

  it("its processes table: jobs without retries counted, a lower bound where the cluster stopped", () => {
    const [order] = DEFINITIONS.definitions
    const counted: CockpitDashboardData = {
      ...DEFINITIONS,
      definitions: [
        { ...order, failedJobs: 10_000, failedJobsAtLeast: true, incidentCount: 12_000 },
        { ...order, id: "2251799813685250", key: "pulse-label", name: "Label", failedJobs: 2 },
      ],
    }
    renderOn(<ProcessDefinitionsTable data={counted} engine="c8" />)
    const capped = screen.getByRole("row", { name: /^Process Order fulfillment/ })
    expect(within(capped).getByText(/≥\s10,000/u)).toBeTruthy()
    expect(within(capped).getByText(/≥\s12,000/u)).toBeTruthy()
    expect(within(capped).queryByText("—")).toBeNull()
    expect(within(screen.getByRole("row", { name: /^Process Label/ })).getByText("2")).toBeTruthy()
  })
})
