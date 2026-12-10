// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import {
  TestViewHost,
  createTestQueryClient,
  type HostAction,
} from "@miragon/pulse-widget-shell/widgets"
import type { ReactNode } from "react"
import {
  ENGINE_BPMN_XML_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { ClusterDetailData, EngineHealthCluster, EngineHealthData } from "../view-models.js"
import type * as DiagramModule from "./bpmn-diagram.js"
import { ClusterDetailWidget } from "./cluster-detail.js"
import { CLUSTER_PROCESS } from "./cluster-process.test-support.js"
import {
  type Gate,
  RETRIED_INCIDENT,
  RETRYABLE_INSTANCE,
  gateWhere,
} from "./cluster-retry.test-support.js"
import { EngineHealthVerdict } from "./engine-health.js"
import { DEGRADED } from "./engine-health.test-support.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { NavProvider } from "./navigation.js"
import { ProcessDefinitionView } from "./process-incidents/view.js"

/**
 * What the chat hears of a cluster that takes the retry (#842 S6), under the gate feed's real
 * answer: the process's Running context says Pulse retries an incident there, as the cockpit's
 * own context does, never that it only reads; and a plan-a-fix hand-off (a cause, the overview's
 * top failures, an instance's Find cause) only where the retry takes the incidents' type, by the
 * rule a row's Retry follows (the gate feed's `clusterRetryTypes`, c8-core's), else the diagnosis.
 */

vi.mock("./bpmn-diagram.js", async (importOriginal) => ({
  ...(await importOriginal<typeof DiagramModule>()),
  BpmnDiagram: () => <div data-testid="diagram" />,
}))

afterEach(cleanup)

const RENDER = { timeout: 15_000 }

/** Renders `view` under the gate; what the model hears and the hand-offs the host is sent. */
function renderUnder(gate: Gate, view: ReactNode, tools: Record<string, unknown> = {}) {
  const contexts: string[] = []
  const actions: HostAction[] = []
  render(
    <NavProvider value={vi.fn()}>
      <TestViewHost
        tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate, ...tools }}
        client={createTestQueryClient()}
        onModelContext={(text) => contexts.push(text)}
        onHostAction={(action) => actions.push(action)}
      >
        {view}
      </TestViewHost>
    </NavProvider>,
  )
  const prompts = () =>
    actions.flatMap((action) => (action.type === "sendFollowUp" ? [JSON.stringify(action)] : []))
  return { contexts, prompts }
}

/** Its prompt, sent by clicking `button`. */
function sent(button: HTMLElement, prompts: () => string[]): string {
  fireEvent.click(button)
  return prompts().at(-1) ?? ""
}

const PLAN = "Show me the plan"

/** The gate answered: the view's model context says the cluster takes the retry. */
const answered = (contexts: string[]) =>
  waitFor(() => expect(contexts.some((text) => text.includes("retries an incident"))).toBe(true))

/** A cause of the cluster `c8`, of `incidentType`. */
const causeOf = (incidentType: string): ClusterDetailData => ({
  activityId: "Activity_Charge",
  activityName: "Charge card",
  incidentType,
  messageSignature: null,
  incidentCount: 1,
  scannedIncidentCount: 1,
  lastHourCount: 1,
  firstSeen: "2026-11-30T08:00:02.000Z",
  latestIncident: "2026-11-30T08:00:02.000Z",
  processDefinitionKeys: ["pulse-dispatch"],
  process: { processDefinitionKey: "pulse-dispatch" },
  representativeMessage: "Card declined",
  incidents: [],
  totalMatching: 0,
  fetchedAt: "2026-11-30T12:00:00.000Z",
  engineId: "c8",
})

/** A top failure of the cluster `c8` at `activityId`, of `incidentType`. */
const topFailure = (activityId: string, incidentType: string): EngineHealthCluster => ({
  ...DEGRADED.clusters[0],
  id: `${activityId}::${incidentType}`,
  activityId,
  incidentType,
})

describe("a cluster that takes the retry, to the chat", RENDER, () => {
  it("is one where Pulse retries an incident in the process's Running context, read-only where it takes none", async () => {
    const process = { ...CLUSTER_PROCESS, engineId: "c8" }
    const tools = {
      [ENGINE_PROCESS_INCIDENTS_DATA]: process,
      [ENGINE_BPMN_XML_DATA]: { processDefinitionId: process.diagramDefinitionId, bpmnXml: "<x/>" },
    }
    for (const [writes, heard, never] of [
      [true, "where Pulse retries an incident of a job without retries", "never changes"],
      [false, "which Pulse reads and never changes", "retries an incident"],
    ] as const) {
      const { contexts } = renderUnder(
        await gateWhere(writes),
        <ProcessDefinitionView data={process} processDefinitionKey="order" engine="c8" />,
        tools,
      )
      const radios = await screen.findByRole("radiogroup", { name: "Process flow display" })
      fireEvent.click(within(radios).getByRole("radio", { name: /^Running/ }))
      const running = () => contexts.filter((text) => text.includes("what runs at each activity"))
      await waitFor(() => expect(running().length).toBeGreaterThan(0))
      expect(running().at(-1)).toContain(heard)
      expect(running().at(-1)).not.toContain(never)
      cleanup()
    }
  })

  it("plans a fix of a cause only where the retry takes its type", async () => {
    for (const [type, plans] of [
      ["JOB_NO_RETRIES", true],
      ["UNHANDLED_ERROR_EVENT", false],
    ] as const) {
      const cause = causeOf(type)
      const { contexts, prompts } = renderUnder(
        await gateWhere(true),
        <ClusterDetailWidget
          data={cause}
          engine="c8"
          activityId={cause.activityId}
          incidentType={type}
          dialect="c8"
        />,
      )
      await answered(contexts)
      const name = plans ? /^Plan a fix in chat/ : /^Explain error in chat/
      const prompt = sent(await screen.findByRole("button", { name }), prompts)
      expect(prompt.includes(PLAN), type).toBe(plans)
      cleanup()
    }
  })

  it("plans a fix of a top failure only where the retry takes its type", async () => {
    const health: EngineHealthData = {
      ...DEGRADED,
      engineId: "c8",
      clusters: [
        topFailure("Activity_Charge", "JOB_NO_RETRIES"),
        topFailure("Activity_Map", "IO_MAPPING_ERROR"),
      ],
    }
    const { prompts } = renderUnder(
      await gateWhere(true),
      <EngineHealthVerdict data={health} engine="c8" dialect="c8" />,
    )
    const rowOf = (activity: string) =>
      screen.findByRole("row", { name: new RegExp(`^Failures at ${activity}`) })
    const retried = await rowOf("Activity_Charge")
    const fixed = await within(retried).findByRole("button", { name: /^Plan a fix in chat/ })
    expect(sent(fixed, prompts)).toContain(PLAN)
    const mapped = await rowOf("Activity_Map")
    expect(within(mapped).queryByRole("button", { name: /^Plan a fix in chat/ })).toBeNull()
    const explained = within(mapped).getByRole("button", { name: /^Explain error in chat/ })
    expect(sent(explained, prompts)).not.toContain(PLAN)
  })

  it("plans no fix of an instance whose incidents the retry does not take", async () => {
    const unhandled = { ...RETRIED_INCIDENT, incidentType: "UNHANDLED_ERROR_EVENT", recovery: null }
    const data = { ...RETRYABLE_INSTANCE, incidents: [unhandled] }
    const { contexts, prompts } = renderUnder(
      await gateWhere(true),
      <InstanceDetailWidget
        data={data}
        processInstanceId={data.instance.id}
        engine="c8"
        dialect="c8"
      />,
    )
    await answered(contexts)
    const prompt = sent(await screen.findByRole("button", { name: /^Find cause in chat/ }), prompts)
    expect(prompt).not.toContain(PLAN)
    expect(prompt).toContain("draft a ticket")
  })
})
