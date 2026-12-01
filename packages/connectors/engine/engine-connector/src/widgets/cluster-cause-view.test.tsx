// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { LocaleProvider } from "@miragon/pulse-ui"
import {
  TestViewHost,
  createTestQueryClient,
  type HostAction,
} from "@miragon/pulse-widget-shell/widgets"
import { ClusterDetailWidget } from "./cluster-detail.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"
import { NavProvider, type NavIntent } from "./navigation.js"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { ClusterDetailData } from "../view-models.js"

/**
 * The cockpit's cause view of a Camunda 8 cluster (#767, slice C7), from what its feed sends
 * (data/contract/cluster-cause.ts): a count the cluster stopped counting shows as a lower bound, a
 * count by a message past the scan says why it is only the scan's, in English and German; a row
 * opens the instance that holds its incident, the incident in focus, since the cockpit's incident
 * view reads Camunda 7 alone; the search finds by ids; the hand-off explains, never plans a fix on
 * the read-only engine, and the model hears the cluster is read-only.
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

/** A cause of a cluster past its scan: the contract's count a lower bound. */
const CAUSE: ClusterDetailData = {
  activityId: "chargePayment",
  activityName: "Charge payment",
  incidentType: "JOB_NO_RETRIES",
  messageSignature: null,
  incidentCount: 10_000,
  incidentCountAtLeast: true,
  scannedIncidentCount: 1_000,
  lastHourCount: 12,
  firstSeen: null,
  latestIncident: "2026-11-30T12:00:00.000Z",
  processDefinitionKeys: ["pulse-order"],
  process: { processDefinitionKey: "pulse-order" },
  representativeMessage: "Card declined for order 1",
  incidents: [
    {
      incidentId: "9000001",
      processInstanceId: "8000001",
      businessKey: "ORD-1",
      processDefinitionKey: "pulse-order",
      processDefinitionName: "Order fulfillment",
      incidentTimestamp: "2026-11-30T12:00:00.000Z",
    },
  ],
  totalMatching: 1_000,
  fetchedAt: "2026-11-30T12:00:05.000Z",
  engineId: "c8",
}

function renderCause(data: ClusterDetailData = CAUSE, locale = "en") {
  const go = vi.fn<(intent: NavIntent) => void>()
  const contexts: string[] = []
  const actions: HostAction[] = []
  render(
    <LocaleProvider locale={locale}>
      <TestViewHost
        tools={tools}
        client={queryClient}
        locale={locale}
        onModelContext={(text) => contexts.push(text)}
        onHostAction={(action) => actions.push(action)}
      >
        <NavProvider value={go}>
          <ClusterDetailWidget
            data={data}
            engine="c8"
            activityId={data.activityId}
            incidentType={data.incidentType}
            messageSignature={data.messageSignature ?? undefined}
            dialect="c8"
          />
        </NavProvider>
      </TestViewHost>
    </LocaleProvider>,
  )
  const prompts = () =>
    actions.flatMap((action) => (action.type === "sendFollowUp" ? [action.prompt] : []))
  return { go, contexts, prompts }
}

describe("the cause view of a Camunda 8 cluster", () => {
  it("says the cluster's count as a lower bound, and a row opens the instance with its incident in focus", () => {
    const { go } = renderCause()
    expect(screen.getByText("≥ 10,000")).toBeTruthy()
    expect(screen.getByText("12")).toBeTruthy()
    fireEvent.click(screen.getByRole("row", { name: "Incident of instance ORD-1" }))
    expect(go).toHaveBeenCalledWith({
      type: "instance-detail",
      processInstanceId: "8000001",
      incidentId: "9000001",
      label: "ORD-1",
    })
  })

  it("searches by ids, explains in the chat and never plans a fix; the model hears it is read-only", async () => {
    const { contexts, prompts } = renderCause()
    expect(screen.getByPlaceholderText("Filter by ID…")).toBeTruthy()
    fireEvent.click(await screen.findByRole("button", { name: /^Explain/ }))
    expect(screen.queryByRole("button", { name: /^Plan/ })).toBeNull()
    await waitFor(() => expect(contexts.at(-1)).toContain("readOnly=true"))
    expect(contexts.at(-1)).toContain('dialect="c8"')
    expect(contexts.at(-1)).toContain("incidentCountAtLeast=10000")
    // The hand-off says the count as a lower bound too, never as the cause's size.
    expect(prompts().at(-1)).toContain("incidentCountAtLeast=10000")
    expect(prompts().at(-1)).not.toMatch(/\bincidentCount=/)
  })

  it("says a last hour the cluster stopped counting as a lower bound, to the operator and the model", async () => {
    const { contexts } = renderCause({
      ...CAUSE,
      lastHourCount: 10_000,
      lastHourCountAtLeast: true,
    })
    expect(screen.getAllByText("≥ 10,000")).toHaveLength(2)
    await waitFor(() => expect(contexts.at(-1)).toContain("lastHourAtLeast=10000"))
    expect(contexts.at(-1)).not.toMatch(/\blastHour=/)
  })

  it.each([
    [
      "en",
      "No engine counts incidents by a message signature, so only the newest 1,000 scanned are counted.",
    ],
    [
      "de",
      "Keine Engine zählt Incidents nach einer Meldungssignatur, darum sind nur die neuesten 1.000 gelesenen gezählt.",
    ],
  ])("says why a count by a message past the scan is only the scan's (%s)", (locale, words) => {
    renderCause(
      { ...CAUSE, messageSignature: "card declined for order <n>", incidentCount: null },
      locale,
    )
    expect(screen.getByText(words)).toBeTruthy()
    // The affected count is the scan's share, as a lower bound.
    expect(screen.queryAllByText(/^≥\s1[.,]000$/).length).toBeGreaterThan(0)
  })

  it("says nothing of a message where the count is known", () => {
    renderCause()
    expect(screen.queryByText(/No engine counts incidents by a message signature/)).toBeNull()
    const kpis = screen.getByText("Affected").closest("[data-slot]") ?? document.body
    expect(within(kpis as HTMLElement).queryByText(/scanned/)).toBeNull()
  })
})
