// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_INCIDENT_DETAIL_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { IncidentDetailData } from "../view-models.js"
import { IncidentDetailWidget } from "./incident-detail.js"
import { VariablesTable } from "./instance-sections.js"
import {
  Seeded,
  adminActions,
  confirmIn,
  installWritePathHarness,
  instance,
  openTab,
  renderInstance,
  task,
} from "./write-path.test-support.js"

// F110 (#696), the writes outside a row: an ended instance, a completed task, an incident's own
// remedy and a saved variable took their control with them, and focus fell to the page. Focus
// moves to the nearest place that remains (lib/write-focus.ts): the next task's control or its
// tab, the view's heading; a variable's edit ends on its row's Edit button, where it began.

installWritePathHarness()

const RENDER = { timeout: 15_000 }

/** The refetch after the write stays in flight: the test reads the write's own outcome. */
const inFlight = () => new Promise(() => undefined)

const spoken = () =>
  Array.from(document.querySelectorAll("[aria-live]"), (region) => region.textContent ?? "").join(
    " ",
  )

describe("focus after a write outside a row (F110)", RENDER, () => {
  it("a cancelled instance's actions leave its bar: the view's heading, which names it, takes the focus", async () => {
    renderInstance(Seeded, instance(), {
      engine_delete_process_instance: () => ({ success: true }),
      [ENGINE_INSTANCE_DETAIL_DATA]: inFlight,
    })
    const cancel = await screen.findByRole("button", { name: "Cancel instance" })
    cancel.focus()
    fireEvent.click(cancel)
    await confirmIn("Cancel instance")

    await waitFor(() => expect(spoken()).toContain("Instance INV-7 cancelled"))
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Cancel instance" })).toBeNull(),
    )
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  it("a completed task leaves its list: the next task's control takes the focus, the last one its tab", async () => {
    const tasks = [task("review", "Review invoice"), task("approve", "Approve invoice")]
    renderInstance(Seeded, instance({ openTasks: tasks, openTaskCount: 2 }), {
      engine_complete_task: () => ({ success: true, outcome: "completed" }),
      [ENGINE_INSTANCE_DETAIL_DATA]: inFlight,
    })
    openTab(/Tasks/)
    const review = (await screen.findByText("Review invoice")).closest<HTMLElement>(
      "[data-write-item]",
    )!
    fireEvent.click(await within(review).findByRole("button", { name: /^Complete/ }))
    const complete = await screen.findByRole("button", { name: "Complete task" })
    complete.focus()
    fireEvent.click(complete)

    await waitFor(() => expect(review.isConnected).toBe(false))
    const approve = screen.getByText("Approve invoice").closest<HTMLElement>("[data-write-item]")!
    expect(approve.contains(document.activeElement)).toBe(true)
    expect(document.activeElement?.tagName).toBe("BUTTON")

    fireEvent.click(document.activeElement!)
    const last = await screen.findByRole("button", { name: "Complete task" })
    last.focus()
    fireEvent.click(last)
    await waitFor(() => expect(approve.isConnected).toBe(false))
    expect(document.activeElement?.getAttribute("role")).toBe("tabpanel")
  })

  it("a saved variable's edit ends on its row's Edit button, as Escape ends it there", async () => {
    render(
      <TestViewHost
        tools={{
          [ENGINE_WIDGET_ACTIONS_DATA]: adminActions(),
          engine_set_process_instance_variable: () => ({ success: true }),
        }}
      >
        <VariablesTable
          variables={{ amount: { value: 42, type: "Integer" } }}
          instanceId="pi-1"
          engine="prod"
          businessKey="ORD-1001"
        />
      </TestViewHost>,
    )
    fireEvent.click(await screen.findByRole("button", { name: /^Edit/ }))
    const entry = screen.getByDisplayValue("42")
    fireEvent.change(entry, { target: { value: "43" } })
    fireEvent.keyDown(entry, { key: "Enter" })

    // Its toast names the instance, as a cluster's does.
    await waitFor(() => expect(spoken()).toContain("Variable amount saved in instance ORD-1001"))
    const edit = screen.getByRole("button", { name: /^Edit/ })
    expect(document.activeElement).toBe(edit)

    fireEvent.click(edit)
    fireEvent.keyDown(screen.getByDisplayValue("43"), { key: "Escape" })
    await waitFor(() => expect(screen.queryByDisplayValue("43")).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Edit/ }))
  })
})

const FAILED_JOB_DETAIL: IncidentDetailData = {
  incidentId: "inc-1",
  incidentType: "failedJob",
  incidentMessage: "Card declined",
  incidentTimestamp: "2026-10-09T09:30:00.000+0000",
  activityId: "charge",
  activityName: "Charge card",
  processDefinitionKey: "invoice",
  processDefinitionId: "invoice:1:abc",
  processDefinitionName: "Invoice",
  processDefinitionVersion: 1,
  processInstanceId: "pi-1",
  businessKey: null,
  cockpitInstanceUrl: null,
  engineVendor: "CIB seven",
  diagramDefinitionId: null,
  job: {
    id: "job-1",
    retries: 0,
    exceptionMessage: "Card declined",
    stacktrace: null,
    dueDate: null,
  },
  externalTask: null,
  recovery: { action: "retry-job", jobId: "job-1" },
  instance: {
    id: "pi-1",
    definitionId: "invoice:1:abc",
    businessKey: null,
    suspended: false,
    ended: false,
  },
  activityTree: null,
  variables: {},
  rootCause: null,
  engineId: "prod",
}

describe("focus after the incident's own remedy (F110)", RENDER, () => {
  it("its Retry gives way to the done mark: the view's heading, which names the incident, takes the focus", async () => {
    render(
      <TestViewHost
        tools={{
          [ENGINE_WIDGET_ACTIONS_DATA]: adminActions(),
          engine_set_job_retries: () => ({ success: true }),
          [ENGINE_INCIDENT_DETAIL_DATA]: inFlight,
        }}
      >
        <IncidentDetailWidget data={FAILED_JOB_DETAIL} incidentId="inc-1" engine="prod" />
      </TestViewHost>,
    )
    const retry = await screen.findByRole("button", { name: /^Retry job/ })
    retry.focus()
    fireEvent.click(retry)

    await waitFor(() => expect(spoken()).toContain("retried"))
    expect(screen.getByText("Retry scheduled")).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })
})
