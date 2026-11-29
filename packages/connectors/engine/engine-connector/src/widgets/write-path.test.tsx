// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import type { ComponentType } from "react"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_INSTANCE_DETAIL_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_LIST_ENGINES,
  ENGINE_WIDGET_ACTIONS_DATA,
} from "../tool-names.js"
import type { JobPanelData } from "../view-models.js"
import { CockpitApp } from "./cockpit-app/app.js"
import { JobPanelWidget } from "./job-panel.js"
import {
  InCockpit,
  Seeded,
  adminActions,
  completeTheOpenTask,
  feedCalls,
  installWritePathHarness,
  instance,
  recorder,
  renderInstance,
  task,
  withProductionRetries,
  type Calls,
} from "./write-path.test-support.js"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"

// #341. Current-state gating lives in `write-state.test.tsx`, refresh completeness in `write-refresh.test.tsx`.

installWritePathHarness()

const AFTER_REVIEW = instance({
  activeActivityIds: ["approve"],
  openTasks: [task("approve", "Approve invoice")],
  variables: { amount: { value: 42, type: "Integer" }, reviewed: { value: true, type: "Boolean" } },
})

/**
 * A case renders widgets in happy-dom and waits for their queries: up to 0.3 s alone, up to 2.2 s
 * on the CI runner, where `pnpm test` runs every package's suite at once on four cores.
 */
const RENDER = { timeout: 15_000 }

describe("completing a user task refreshes the instance (N99)", RENDER, () => {
  it("seeded: the start data is a seed, and the view refetches and shows the next task", async () => {
    const calls: Calls = []
    renderInstance(Seeded, instance(), {
      ...recorder(calls, "engine_complete_task", () => ({ success: true, outcome: "completed" })),
      ...recorder(calls, ENGINE_INSTANCE_DETAIL_DATA, () => AFTER_REVIEW),
    })
    expect(await screen.findByText("Review invoice")).toBeTruthy()
    // The tool result just carried the seed.
    expect(feedCalls(calls)).toHaveLength(0)

    await completeTheOpenTask()

    expect(await screen.findByText("Approve invoice")).toBeTruthy()
    expect(screen.queryByText("Review invoice")).toBeNull()
    // The refetch is scoped to the engine and instance the seed came from.
    expect(feedCalls(calls)).toEqual([
      [ENGINE_INSTANCE_DETAIL_DATA, { processInstanceId: "pi-1", engine: "prod" }],
    ])
    expect(calls[0]).toEqual([
      "engine_complete_task",
      { taskId: "review", variables: {}, engine: "prod" },
    ])
  })

  it("cockpit: the self-fetched instance refetches after the completion", async () => {
    const calls: Calls = []
    let current = instance()
    renderInstance(InCockpit, null, {
      ...recorder(calls, "engine_complete_task", () => {
        current = AFTER_REVIEW
        return { success: true, outcome: "completed" }
      }),
      ...recorder(calls, ENGINE_INSTANCE_DETAIL_DATA, () => current),
    })
    expect(await screen.findByText("Review invoice")).toBeTruthy()

    await completeTheOpenTask()

    expect(await screen.findByText("Approve invoice")).toBeTruthy()
    expect(feedCalls(calls)).toHaveLength(2)
  })

  it("offers no Suspend/Cancel from the refetch's FIRST failure on, not after the client's retries", async () => {
    // The runtime read is a 404 now; the stale snapshot must not offer actions, not even during the
    // ~7 s of production retries.
    withProductionRetries()
    const calls: Calls = []
    const contexts: string[] = []
    renderInstance(
      Seeded,
      instance(),
      {
        engine_complete_task: () => ({ success: true, outcome: "completed" }),
        ...recorder(calls, ENGINE_INSTANCE_DETAIL_DATA, () => {
          throw new Error("Process instance with id pi-1 does not exist")
        }),
      },
      (text) => contexts.push(text),
    )
    expect(await screen.findByRole("button", { name: "Suspend" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Cancel instance" })).toBeTruthy()
    await waitFor(() => expect(contexts.at(-1)).toContain('state="running"'))

    await completeTheOpenTask()

    // The strip under the view's bar says the view could not be refreshed (the kit's words);
    // the engine's own reason waits under its Details.
    const reason = await screen.findByText(/pi-1 does not exist/)
    const strip = reason.closest<HTMLElement>('[data-slot="status-strip"]')!
    expect(within(strip).getByText("Couldn't refresh this view")).toBeTruthy()
    fireEvent.click(within(strip).getByRole("button", { name: "Details" }))
    expect(reason.hidden).toBe(false)
    // One attempt so far: the client is still retrying, the gate is closed already.
    expect(feedCalls(calls)).toHaveLength(1)
    // The model is not told the instance still runs.
    await waitFor(() => expect(contexts.at(-1)).toContain('state="unconfirmed"'))
    expect(screen.queryByRole("button", { name: "Suspend" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Cancel instance" })).toBeNull()
    // The way out of the stale state: retry the read.
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })
})

describe("a confirmation names its target (N108)", RENDER, () => {
  it("cancel: names instance, business key and engine; Keep instance vs Cancel instance", async () => {
    const calls: Calls = []
    renderInstance(Seeded, instance(), {
      ...recorder(calls, "engine_delete_process_instance", () => ({ success: true })),
    })
    fireEvent.click(await screen.findByRole("button", { name: "Cancel instance" }))

    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("pi-1")).toBeTruthy()
    expect(within(dialog).getByText("INV-7")).toBeTruthy()
    expect(within(dialog).getByText("prod")).toBeTruthy()
    const buttons = within(dialog)
      .getAllByRole("button")
      .map((b) => b.textContent)
    expect(buttons).toContain("Keep instance")
    expect(buttons).toContain("Cancel instance")
    // Never a bare "Cancel" next to "Cancel instance".
    expect(buttons).not.toContain("Cancel")

    fireEvent.click(within(dialog).getByRole("button", { name: "Keep instance" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(calls).toHaveLength(0)
  })

  it("suspend: names the instance; Keep running vs Suspend instance", async () => {
    const calls: Calls = []
    renderInstance(Seeded, instance(), {
      ...recorder(calls, "engine_set_process_instance_suspension", () => ({ success: true })),
      [ENGINE_INSTANCE_DETAIL_DATA]: () => instance(),
    })
    fireEvent.click(await screen.findByRole("button", { name: "Suspend" }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("pi-1")).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Keep running" })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Suspend instance" }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual([
      "engine_set_process_instance_suspension",
      { processInstanceId: "pi-1", suspended: true, engine: "prod" },
    ])
  })

  it("resolve: names the incident and its instance; Keep open vs Mark as resolved", async () => {
    const calls: Calls = []
    const withIncident = instance({
      incidents: [
        {
          id: "inc-9",
          processInstanceId: "pi-1",
          incidentType: "invoiceMismatch",
          incidentMessage: "amount mismatch",
          incidentTimestamp: "2026-10-10T08:00:00.000+0000",
          activityId: "match",
          activityName: null,
          cockpitInstanceUrl: null,
          businessKey: null,
          recovery: { action: "resolve" },
        },
      ],
      incidentCount: 1,
      openTasks: [],
      openTaskCount: 0,
    })
    renderInstance(Seeded, withIncident, {
      ...recorder(calls, "engine_resolve_incident", () => ({ success: true })),
    })
    fireEvent.click(await screen.findByRole("button", { name: /^Mark as resolved \(/ }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText("inc-9")).toBeTruthy()
    expect(within(dialog).getByText("Invoice mismatch")).toBeTruthy()
    expect(within(dialog).getByText("pi-1")).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Keep open" })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark as resolved" }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual(["engine_resolve_incident", { incidentId: "inc-9", engine: "prod" }])
  })
})

describe("the cockpit refreshes and retries instead of dead-ending (N103)", RENDER, () => {
  it("an instance that failed to load offers a Retry", async () => {
    let fail = true
    renderInstance(InCockpit, null, {
      [ENGINE_INSTANCE_DETAIL_DATA]: () => {
        if (fail) throw new Error("engine timeout")
        return instance()
      },
    })
    expect(await screen.findByText("engine timeout")).toBeTruthy()
    fail = false
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByText("Review invoice")).toBeTruthy()
  })

  it("the cockpit's Refresh re-reads the open view's feed", async () => {
    const overviewCalls: unknown[] = []
    const Cockpit: ComponentType<Record<string, unknown>> = () => (
      <CockpitApp
        data={{
          engineId: "prod",
          engines: [{ id: "prod", environment: "default" }],
          start: null,
        }}
      />
    )
    render(
      <TestViewHost
        tools={{
          [ENGINE_LIST_ENGINES]: { engines: [{ id: "prod" }], defaultEngineId: null },
          [ENGINE_HEALTH_DATA]: (args: Record<string, unknown>) => {
            overviewCalls.push(args)
            throw new Error("not under test")
          },
          [ENGINE_COCKPIT_OVERVIEW_DATA]: (args: Record<string, unknown>) => {
            overviewCalls.push(args)
            return {
              summary: {
                totalDefinitions: 0,
                totalRunningInstances: 0,
                totalFailedJobs: 0,
                totalIncidents: 0,
              },
              definitions: [],
              engineId: "prod",
            }
          },
        }}
      >
        <Cockpit />
      </TestViewHost>,
    )
    const refresh = await screen.findByRole("button", { name: "Refresh" })
    await waitFor(() => expect(overviewCalls.length).toBeGreaterThan(0))
    const before = overviewCalls.length
    fireEvent.click(refresh)
    await waitFor(() => expect(overviewCalls.length).toBeGreaterThan(before))
  })
})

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

const JOBS: JobPanelData = {
  totalCount: 1,
  allCount: 1,
  failedCount: 1,
  fetchedAt: "2026-10-26T08:00:00.000Z",
  jobs: [FAILED_JOB],
  filters: { failedOnly: true },
  engineId: "prod",
}

describe("the cockpit's seeded start view refreshes after a write (K46)", RENDER, () => {
  it("job panel: Retry refetches the seeded page, so the retried job leaves the failed-only list", async () => {
    const calls: Calls = []
    const AFTER_RETRY: JobPanelData = { ...JOBS, totalCount: 0, failedCount: 0, jobs: [] }
    render(
      <TestViewHost
        tools={{
          [ENGINE_WIDGET_ACTIONS_DATA]: adminActions(),
          ...recorder(calls, "engine_set_job_retries", () => ({ success: true })),
          ...recorder(calls, ENGINE_JOBS_DATA, () => AFTER_RETRY),
        }}
      >
        <JobPanelWidget data={JOBS as never} engine="prod" failedOnly />
      </TestViewHost>,
    )
    fireEvent.click(await screen.findByRole("button", { name: /^Retry job \(/ }))

    expect(await screen.findByText("No jobs in this selection.")).toBeTruthy()
    expect(calls.map(([name]) => name)).toEqual(["engine_set_job_retries", ENGINE_JOBS_DATA])
    expect(calls[1][1]).toMatchObject({ engine: "prod", failedOnly: true, firstResult: 0 })
  })
})
