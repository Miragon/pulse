// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"
import { NavProvider, type NavIntent } from "./navigation.js"
import { CLUSTER_PROCESS } from "./cluster-process.test-support.js"
import { ActivityIncidentList } from "./process-incidents/list.js"
import { ENGINE_ACTIVITY_INCIDENTS_DATA, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { ActivityIncidentsData, ProcessIncidentsData } from "../view-models.js"

/**
 * The incidents per activity of a Camunda 8 cluster's process (#767, slice C7), from what its feeds
 * send (data/contract/cluster-activities.ts, cluster-activity-incidents.ts): a group counts the
 * incidents raised at its element, a lower bound where the cluster stopped counting; its rows are
 * the incidents raised there, offering no remedy on the read-only engine, its footer a lower bound
 * as one; a row opens the instance that holds its incident, the incident in focus.
 */

let queryClient = createTestQueryClient()
afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

let gate: unknown
beforeAll(async () => {
  gate = await widgetActionsFeedFor("read-only")
})

/** The cluster's process with its groups: a lower bound at the undivided container's own. */
const GROUPED: ProcessIncidentsData = {
  ...CLUSTER_PROCESS,
  activities: [
    {
      activityId: "Activity_Ship",
      activityName: "Ship order",
      representativeMessage: null,
      firstSeen: null,
      latestIncident: null,
      incidentCount: 10_000,
      incidentCountAtLeast: true,
    },
    {
      activityId: "Activity_ChargePayment",
      activityName: "Charge payment",
      representativeMessage: "Card declined",
      firstSeen: "2026-11-30T12:00:00.000Z",
      latestIncident: "2026-11-30T12:00:00.000Z",
      incidentCount: 1,
    },
  ],
}

/** A first page of a group with more, counted past the cluster's cap. */
const ROWS: ActivityIncidentsData = {
  processDefinitionKey: "order",
  activityId: "Activity_Ship",
  incidents: [
    {
      id: "9000001",
      processInstanceId: "8000001",
      businessKey: "ORD-1",
      incidentType: "JOB_NO_RETRIES",
      incidentMessage: "Carrier unreachable",
      incidentTimestamp: "2026-11-30T12:00:00.000Z",
      activityId: "Activity_Ship",
      activityName: null,
      recovery: null,
      cockpitInstanceUrl: null,
    },
  ],
  totalCount: 10_000,
  totalCountAtLeast: true,
  next: "1",
  engineId: "orders-c8",
}

function renderList(locale = "en") {
  const go = vi.fn<(intent: NavIntent) => void>()
  render(
    <LocaleProvider locale={locale}>
      <TestViewHost
        tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate, [ENGINE_ACTIVITY_INCIDENTS_DATA]: ROWS }}
        client={queryClient}
        locale={locale}
      >
        <NavProvider value={go}>
          <ActivityIncidentList
            data={GROUPED}
            processDefinitionKey="order"
            engine="orders-c8"
            dialect="c8"
          />
        </NavProvider>
      </TestViewHost>
    </LocaleProvider>,
  )
  return go
}

describe("the incidents per activity of a Camunda 8 cluster's process", () => {
  it("groups by activity, a count the cluster stopped at as a lower bound", () => {
    renderList()
    expect(screen.getByRole("heading", { name: "Incidents by activity" })).toBeTruthy()
    const ship = screen.getByRole("button", { name: /^Ship order/ })
    expect(ship.closest('[data-slot="group-summary"]')?.textContent).toContain("10k+")
    expect(screen.queryByText(/Pulse could not tell/)).toBeNull()
  })

  it("lists a group's rows with no remedy, its total a lower bound, a row opening its instance", async () => {
    const go = renderList()
    fireEvent.click(screen.getByRole("button", { name: /^Ship order/ }))
    const row = await screen.findByRole("row", { name: "Incident of instance ORD-1" })
    expect(within(row).queryByRole("button", { name: /^(Retry|Resolve)/ })).toBeNull()
    expect(screen.getByText(/of ≥\s10,000/)).toBeTruthy()
    fireEvent.click(within(row).getByText("Carrier unreachable"))
    expect(go).toHaveBeenCalledWith({
      type: "instance-detail",
      processInstanceId: "8000001",
      incidentId: "9000001",
      label: "ORD-1",
    })
  })
})
