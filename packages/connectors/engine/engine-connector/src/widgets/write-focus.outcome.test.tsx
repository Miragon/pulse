// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_INSTANCE_DETAIL_DATA, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { IncidentInstance, JobPanelData } from "../view-models.js"
import { JobPanelWidget } from "./job-panel.js"
import {
  FAILED_JOB_INCIDENT,
  Seeded,
  adminActions,
  completeTheOpenTask,
  installWritePathHarness,
  instance,
  openTab,
  renderInstance,
} from "./write-path.test-support.js"

// F110 (#696), the rule of lib/write-focus.ts for what a screen reader hears: every write's
// outcome is said aloud once. Its toast says a success and a failure a retry may change; the
// dialog that confirmed a write says its failure; a refusal no retry changes, which raises no
// toast, is said by its control's error line. Whatever else shows the same outcome (a done mark,
// a delegated task's note, the control's error line beside a toast or a dialog) stays on screen,
// no second live region.
// A failed retry was said twice before: by the toast and by the row's line (role="alert").

installWritePathHarness()

const RENDER = { timeout: 15_000 }

const engineFails = () => ({
  isError: true,
  content: [{ type: "text", text: "[500 ProcessEngineException] boom (engine prod)" }],
})

const READ_ONLY = () => ({
  isError: true,
  content: [
    {
      type: "text",
      text: '[ENGINE_READ_ONLY] Engine "prod" is read-only on this server: its profile sets readOnly, so no tool writes to it. Nothing was sent.',
    },
  ],
})

const LIVE = '[aria-live]:not([aria-live="off"]), [role="alert"], [role="status"]'

/** The live regions a screen reader hears `words` from: the outermost ones that hold them. */
function saying(words: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(LIVE)).filter(
    (region) =>
      (region.textContent ?? "").includes(words) &&
      !region.parentElement?.closest(LIVE)?.textContent?.includes(words),
  )
}

/** The failure in words, on screen: the error line at its control, a toast aside. */
const shown = (words: string) =>
  Array.from(document.querySelectorAll('[data-slot="error-state"]')).filter((state) =>
    state.textContent?.includes(words),
  )

const HTTP_500 = "Engine prod reported an error (HTTP 500)"

const FAILED_JOB: JobPanelData["jobs"][number] = {
  id: "job-1",
  processInstanceId: "pi-1",
  processDefinitionKey: "invoice",
  processDefinitionId: "invoice:1:abc",
  processDefinitionName: null,
  activityId: "chargeCard",
  activityName: null,
  retries: 0,
  exceptionMessage: "Card declined",
  dueDate: null,
  suspended: false,
  priority: 0,
  createTime: "2026-06-11T08:00:00.000Z",
}

function renderJobs(answer: () => unknown) {
  render(
    <TestViewHost
      tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: adminActions(), engine_set_job_retries: answer }}
    >
      <JobPanelWidget
        data={{
          totalCount: 1,
          allCount: 1,
          failedCount: 1,
          fetchedAt: "2026-10-26T08:00:00.000Z",
          jobs: [FAILED_JOB],
          filters: { failedOnly: true },
          engineId: "prod",
        }}
        engine="prod"
        failedOnly
      />
    </TestViewHost>,
  )
}

const RESOLVABLE: IncidentInstance = {
  ...FAILED_JOB_INCIDENT,
  id: "inc-9",
  incidentType: "invoiceMismatch",
  recovery: { action: "resolve" },
}

const withIncidents = (incidents: IncidentInstance[]) =>
  instance({ incidents, incidentCount: incidents.length, openTasks: [], openTaskCount: 0 })

const HOLD = { [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined) }

describe("a write's outcome is said aloud once (F110)", RENDER, () => {
  it("a retried job: its toast says it, the done mark only shows it", async () => {
    renderJobs(() => ({ success: true }))
    fireEvent.click(await screen.findByRole("button", { name: /^Retry job/ }))
    await waitFor(() => expect(saying("Job for instance pi-1 retried")).toHaveLength(1))
    expect(saying("Retry scheduled")).toEqual([])
  })

  it("a failed job retry: its toast says it, the row's line only shows it", async () => {
    renderJobs(engineFails)
    fireEvent.click(await screen.findByRole("button", { name: /^Retry job/ }))
    await waitFor(() => expect(shown(HTTP_500)).toHaveLength(1))
    await waitFor(() => expect(saying(HTTP_500)).toHaveLength(1))
    expect(saying(HTTP_500)[0].dataset.slot).toBe("toast-viewport")
  })

  it("a failed incident retry: its toast says it, the row's line only shows it", async () => {
    renderInstance(Seeded, withIncidents([FAILED_JOB_INCIDENT]), {
      ...HOLD,
      engine_set_job_retries: engineFails,
    })
    const row = await screen.findByRole("row", { name: /Charge card/ })
    fireEvent.click(await within(row).findByRole("button", { name: /^Retry/ }))
    await waitFor(() => expect(shown(HTTP_500)).toHaveLength(1))
    await waitFor(() => expect(saying(HTTP_500)).toHaveLength(1))
    expect(saying(HTTP_500)[0].dataset.slot).toBe("toast-viewport")
  })

  it("a failed resolve: the dialog that confirmed it says it, the row's line only shows it", async () => {
    renderInstance(Seeded, withIncidents([RESOLVABLE]), {
      ...HOLD,
      engine_resolve_incident: engineFails,
    })
    fireEvent.click(await screen.findByRole("button", { name: /^Mark as resolved/ }))
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark as resolved" }))
    await waitFor(() => expect(shown(HTTP_500)).toHaveLength(2))
    expect(saying(HTTP_500)).toHaveLength(1)
    expect(dialog.contains(saying(HTTP_500)[0])).toBe(true)
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep open" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(shown(HTTP_500)).toHaveLength(1)
    expect(saying(HTTP_500)).toEqual([])
  })

  it("a delegated task handed back: its toast says it, the form's note only shows it", async () => {
    renderInstance(Seeded, instance(), {
      ...HOLD,
      engine_complete_task: () => ({
        success: true,
        taskId: "review",
        outcome: "resolved",
        assignee: "mary",
      }),
    })
    openTab(/Tasks/)
    await completeTheOpenTask()
    await waitFor(() => expect(saying("Task Review invoice handed back to mary")).toHaveLength(1))
    expect(screen.getByText(/goes back to mary instead of being completed/)).toBeTruthy()
    expect(saying("mary")).toHaveLength(1)
    expect(saying("mary")[0].dataset.slot).toBe("toast-viewport")
  })

  it("a refusal no retry changes raises no toast: the row's line says it", async () => {
    renderJobs(READ_ONLY)
    fireEvent.click(await screen.findByRole("button", { name: /^Retry job/ }))
    const words = "read-only"
    await waitFor(() => expect(shown(words)).toHaveLength(1))
    expect(saying(words)).toHaveLength(1)
    expect(saying(words)[0].getAttribute("role")).toBe("alert")
  })

  it("a failed variable save and a failed completion: each said once, by its toast", async () => {
    renderInstance(Seeded, instance(), {
      ...HOLD,
      engine_set_process_instance_variable: engineFails,
      engine_complete_task: engineFails,
    })
    openTab(/Variables/)
    fireEvent.click(await screen.findByRole("button", { name: /^Edit/ }))
    fireEvent.change(screen.getByDisplayValue("42"), { target: { value: "43" } })
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }))
    await waitFor(() => expect(shown(HTTP_500)).toHaveLength(1))
    await waitFor(() => expect(saying("Couldn't save variable amount")).toHaveLength(1))
    expect(saying(HTTP_500)).toHaveLength(1)

    openTab(/Tasks/)
    await completeTheOpenTask()
    await waitFor(() => expect(saying("Couldn't complete task Review invoice")).toHaveLength(1))
    const form = screen
      .getByRole("button", { name: "Complete task" })
      .closest<HTMLElement>("[data-write-item]")!
    await waitFor(() => expect(form.querySelector('[data-slot="error-state"]')).not.toBeNull())
    // The toasts hold both failures, each line only shows its own: one live region says them.
    expect(saying(HTTP_500)).toHaveLength(1)
    expect(saying(HTTP_500)[0].dataset.slot).toBe("toast-viewport")
  })
})
