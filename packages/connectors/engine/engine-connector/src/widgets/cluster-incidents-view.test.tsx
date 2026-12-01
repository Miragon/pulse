// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { IncidentsDashboard } from "./incidents-dashboard/view.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"
import { NavProvider, type NavIntent } from "./navigation.js"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { IncidentsDashboardData } from "../view-models.js"

/**
 * The cockpit's incidents of a Camunda 8 cluster (#767, slice C2), rendered: a count the cluster
 * stopped counting shows as a lower bound (`≥ n`), a breakdown names the newest incidents it read,
 * and an activity opens its process with its incidents in focus (the cause view reads Camunda 7
 * alone, C7), where on a Camunda 7 engine it opens its failure cluster.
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

const INCIDENTS: IncidentsDashboardData = {
  totalCount: 10_001,
  totalCountAtLeast: true,
  processCount: 2,
  affectedActivityCount: null,
  latestIncident: "2026-11-30T12:00:00.000Z",
  processes: [
    {
      processDefinitionKey: "pulse-order",
      processDefinitionName: "Order fulfillment",
      latestVersion: 2,
      runningInstances: 3,
      incidentCount: 10_000,
      incidentCountAtLeast: true,
      scannedIncidentCount: 3,
      affectedActivityCount: null,
      latestIncident: "2026-11-30T12:00:00.000Z",
      cockpitUrl: null,
      activities: [
        {
          activityId: "chargePayment",
          incidentType: "JOB_NO_RETRIES",
          activityName: "Charge payment",
          scannedIncidentCount: 3,
          representativeMessage: "Card declined",
          firstSeen: null,
          latestIncident: "2026-11-30T12:00:00.000Z",
        },
      ],
    },
  ],
  filters: {},
  fetchedAt: "2026-11-30T12:00:05.000Z",
  engineVendor: "Camunda 8",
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

describe("the incidents of a Camunda 8 cluster", { timeout: 15_000 }, () => {
  it("says its lower bounds, and its activity rows open the process with its incidents in focus", () => {
    const go = renderOn(<IncidentsDashboard data={INCIDENTS} engine="c8" dialect="c8" />)
    expect(screen.getByText("≥ 10,001 open in 2 processes")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /^Order fulfillment/ }))
    expect(screen.getByText(/^Breakdown of the newest 3 of ≥ 10,000/)).toBeTruthy()
    fireEvent.click(screen.getByRole("row", { name: /Charge payment/ }))
    expect(go).toHaveBeenCalledWith({
      type: "process-incidents",
      processDefinitionKey: "pulse-order",
      label: "Order fulfillment",
    })
  })

  it("on a Camunda 7 engine an activity row opens its failure cluster, as before", () => {
    const go = renderOn(<IncidentsDashboard data={INCIDENTS} engine="c7" />)
    fireEvent.click(screen.getByRole("button", { name: /^Order fulfillment/ }))
    fireEvent.click(screen.getByRole("row", { name: /Charge payment/ }))
    expect(go).toHaveBeenCalledWith({
      type: "cluster-detail",
      activityId: "chargePayment",
      incidentType: "JOB_NO_RETRIES",
      label: "Charge payment",
    })
  })
})
