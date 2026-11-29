// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import {
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { IncidentInstance, JobPanelData } from "../view-models.js"
import { JobPanelWidget } from "./job-panel.js"
import {
  FAILED_JOB_INCIDENT,
  Seeded,
  adminActions,
  confirmIn,
  installWritePathHarness,
  instance,
  renderInstance,
} from "./write-path.test-support.js"

// F110 (#696): a write in a row replaced its focused button with a done mark, and a confirmed
// write closed its dialog onto a button that was gone: focus fell to the page each time. One rule
// for every write (lib/write-focus.ts): focus moves to the nearest place that remains, the row
// while it opens, else the row in its place, else the list's or tab's tab stop, else the view's
// heading; the toast's live region says the outcome, once.

installWritePathHarness()

const RENDER = { timeout: 15_000 }

/** A promise the test settles: a refetch held in flight. */
function held<T>() {
  let release: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const job = (id: string, activityId: string): JobPanelData["jobs"][number] => ({
  id,
  processInstanceId: `pi-${id}`,
  processDefinitionKey: "invoice",
  processDefinitionId: "invoice:1:abc",
  processDefinitionName: null,
  activityId,
  activityName: null,
  retries: 0,
  exceptionMessage: "Card declined",
  dueDate: null,
  suspended: false,
  priority: 0,
  createTime: "2026-06-11T08:00:00.000Z",
})

const page = (jobs: JobPanelData["jobs"]): JobPanelData => ({
  totalCount: jobs.length,
  allCount: jobs.length,
  failedCount: jobs.length,
  fetchedAt: "2026-10-26T08:00:00.000Z",
  jobs,
  filters: { failedOnly: true },
  engineId: "prod",
})

/** The live regions' text: where a screen reader hears what changed without moving there. */
const spoken = () =>
  Array.from(document.querySelectorAll("[aria-live]"), (region) => region.textContent ?? "").join(
    " ",
  )

describe("focus after a write in a row (F110)", RENDER, () => {
  it("a retried job's row takes the focus its Retry had; a refetch that drops the row hands it on", async () => {
    const refetch = held<JobPanelData>()
    render(
      <TestViewHost
        tools={{
          [ENGINE_WIDGET_ACTIONS_DATA]: adminActions(),
          engine_set_job_retries: () => ({ success: true }),
          [ENGINE_JOBS_DATA]: () => refetch.promise,
        }}
      >
        <JobPanelWidget
          data={page([job("j1", "chargeCard"), job("j2", "shipOrder")]) as never}
          engine="prod"
          failedOnly
        />
      </TestViewHost>,
    )
    const first = await screen.findByRole("row", { name: /chargeCard/ })
    const retry = await within(first).findByRole("button", { name: /Retry/ })
    retry.focus()
    fireEvent.click(retry)

    await waitFor(() => expect(spoken()).toContain("Job for instance pi-j1 retried"))
    expect(document.activeElement).toBe(first)
    // The row names its job, not the outcome: the toast said that, once.
    expect(first.getAttribute("aria-label")).not.toMatch(/retried/i)
    const done = within(first).getByText("Retry scheduled")
    expect(done.closest("[aria-live], [role='status'], [role='alert']")).toBeNull()

    refetch.release(page([job("j2", "shipOrder")]))
    await waitFor(() => expect(first.isConnected).toBe(false))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("row", { name: /shipOrder/ })),
    )
  })
})

const SECOND_INCIDENT: IncidentInstance = {
  ...FAILED_JOB_INCIDENT,
  id: "inc-2",
  activityId: "ship",
  activityName: "Ship order",
  recovery: { action: "retry-job", jobId: "job-2" },
}

const RESOLVABLE: IncidentInstance = {
  ...FAILED_JOB_INCIDENT,
  id: "inc-9",
  incidentType: "invoiceMismatch",
  activityId: "match",
  activityName: "Match invoice",
  recovery: { action: "resolve" },
}

function withIncidents(incidents: IncidentInstance[]) {
  return instance({ incidents, incidentCount: incidents.length, openTasks: [], openTaskCount: 0 })
}

describe("focus after a write on an incident's row (F110)", RENDER, () => {
  it("a retried incident's row opens nothing more: the next incident's row takes the focus", async () => {
    renderInstance(Seeded, withIncidents([FAILED_JOB_INCIDENT, SECOND_INCIDENT]), {
      engine_set_job_retries: () => ({ success: true }),
      [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
    })
    const first = await screen.findByRole("row", { name: /Charge card/ })
    const retry = await within(first).findByRole("button", { name: /Retry/ })
    retry.focus()
    fireEvent.click(retry)

    await waitFor(() => expect(spoken()).toContain("retried"))
    expect(document.activeElement).toBe(screen.getByRole("row", { name: /Ship order/ }))
  })

  it("a resolve confirmed in its dialog: focus comes back to the list, never to the page", async () => {
    renderInstance(Seeded, withIncidents([RESOLVABLE]), {
      engine_resolve_incident: () => ({ success: true }),
      [ENGINE_INSTANCE_DETAIL_DATA]: () => new Promise(() => undefined),
    })
    const resolve = await screen.findByRole("button", { name: /Mark as resolved/ })
    resolve.focus()
    fireEvent.click(resolve)
    await confirmIn("Mark as resolved")

    await waitFor(() => expect(spoken()).toContain("marked as resolved"))
    const active = document.activeElement
    expect(active).not.toBe(document.body)
    // The one incident's row opens nothing more: its list's tab stop holds the focus.
    expect(active?.matches('[role="region"], [role="tabpanel"]')).toBe(true)
    expect(active?.contains(screen.getByText("Marked as resolved"))).toBe(true)
  })
})
