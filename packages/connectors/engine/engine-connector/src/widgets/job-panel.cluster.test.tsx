// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { createTestQueryClient, TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { JobPanelData } from "../view-models.js"
import { ENGINE_JOBS_DATA, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import { JobPanelWidget } from "./job-panel.js"

/**
 * The jobs of a Camunda 8 cluster in the cockpit (slice J4 of #841): the list pages by the cursor
 * its page names (`after`), never by an offset; each segment counts what the cluster counted, a
 * lower bound (`≥ n`) where it stopped, in the bar, the segments and the footer; a cluster's job
 * names no suspension and no priority (null), which no cell shows as a value; nothing writes, so no
 * retry shows even where the toolset holds one, the cluster's profile being read-only; its triage
 * hands off as a Camunda 7 engine's does, now that the model lists a cluster's jobs (#841 M6, which
 * decision 4 waited for), while a row's hand-offs stay a Camunda 7 engine's.
 */

afterEach(cleanup)

const job = (id: string, retries: number): JobPanelData["jobs"][number] => ({
  id,
  processInstanceId: `22517998136${id}`,
  processDefinitionKey: "pulse-order",
  processDefinitionId: "2251799813685326",
  processDefinitionName: "Order fulfillment",
  activityId: "Activity_ChargePayment",
  activityName: "Charge payment",
  retries,
  exceptionMessage: retries === 0 ? "the card gateway is unreachable" : null,
  dueDate: null,
  suspended: null,
  priority: null,
  createTime: null,
})

/** A cluster's first page: two jobs of past 10,000, the next page's cursor, 12 without retries. */
const FIRST: JobPanelData = {
  totalCount: 10_000,
  totalCountAtLeast: true,
  allCount: 10_000,
  allCountAtLeast: true,
  failedCount: 12,
  next: "cursor-1",
  jobs: [job("01", 0), job("02", 0)],
  filters: {},
  fetchedAt: "2026-12-06T08:00:00.000Z",
  engineId: "orders-c8",
}

/** The page after it: one more job, the last page. */
const LATER: JobPanelData = { ...FIRST, next: null, jobs: [job("03", 3)] }

/** The cockpit's jobs of `engine` over the feed, whose calls are recorded. */
function renderJobs({
  data = FIRST,
  engine = "orders-c8",
  dialect = "c8" as const,
}: { data?: JobPanelData; engine?: string; dialect?: "c7" | "c8" } = {}) {
  const calls: Array<Record<string, unknown>> = []
  render(
    <TestViewHost
      client={createTestQueryClient()}
      writes
      tools={{
        [ENGINE_JOBS_DATA]: (args: Record<string, unknown>) => {
          calls.push(args)
          return args.after === "cursor-1" ? LATER : data
        },
        // The toolset holds the retry, and the server names the cluster read-only, as it does.
        [ENGINE_WIDGET_ACTIONS_DATA]: {
          allowedActions: ["engine_set_job_retries"],
          readOnlyEngines: dialect === "c8" ? [engine] : [],
        },
      }}
    >
      <JobPanelWidget data={data} engine={engine} dialect={dialect} />
    </TestViewHost>,
  )
  return { calls }
}

const rows = () => screen.getAllByRole("row", { name: /^Job at Charge payment/ })
const scopes = () => screen.getByRole("radiogroup", { name: "Show jobs" })

describe("the jobs of a Camunda 8 cluster", () => {
  it("pages by the cursor the page names, never by an offset", async () => {
    const { calls } = renderJobs()
    expect(rows()).toHaveLength(2)
    fireEvent.click(screen.getByRole("button", { name: /^Load more/ }))
    await waitFor(() => expect(rows()).toHaveLength(3))
    expect(calls.at(-1)).toEqual({ engine: "orders-c8", after: "cursor-1", maxResults: 50 })
    // The last page names no cursor: nothing more to load.
    expect(screen.queryByRole("button", { name: /^Load more/ })).toBeNull()
  })

  it("says each count the cluster stopped at as a lower bound: the bar, the segment, the footer", () => {
    renderJobs()
    expect(screen.getByText(/^≥\s10,000 total$/)).toBeTruthy()
    const all = within(scopes()).getByRole("radio", { name: /^All/ })
    expect(all.textContent).toMatch(/≥\s?10,000|10k\+/)
    const without = within(scopes()).getByRole("radio", { name: /^Without retries/ })
    expect(without.textContent).toContain("12")
    expect(without.textContent).not.toMatch(/≥|\+/)
    expect(screen.getByText(/^Showing 2 of ≥\s10,000 jobs/)).toBeTruthy()
  })

  it("shows no suspension, priority or due date of its jobs as a value", () => {
    renderJobs()
    const table = screen.getByRole("table", { name: "Jobs" })
    expect(table.textContent).not.toMatch(/null|undefined|NaN/)
  })

  it("offers no write: no retry, though the toolset holds one, and no actions column", async () => {
    renderJobs()
    // The gate feed answers before a control could show: wait for its read to settle.
    await waitFor(() => expect(rows()).toHaveLength(2))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole("button", { name: /^Retry job/ })).toBeNull()
    expect(screen.queryByRole("columnheader", { name: "Actions" })).toBeNull()
  })

  it("offers the triage, which the model's jobs screen answers, and no row menu", async () => {
    renderJobs()
    await waitFor(() => expect(rows()).toHaveLength(2))
    expect(screen.getByRole("button", { name: /^Assess/ })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^More actions/ })).toBeNull()
  })

  it("offers no triage where no job on screen lacks retries", async () => {
    renderJobs({ data: { ...FIRST, failedCount: 0, jobs: [job("03", 3)] } })
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.queryByRole("button", { name: /^Assess/ })).toBeNull()
  })

  it("where a Camunda 7 engine's jobs offer both, the triage and a row's menu", async () => {
    const c7: JobPanelData = {
      ...FIRST,
      totalCountAtLeast: undefined,
      allCountAtLeast: undefined,
      next: undefined,
    }
    renderJobs({ data: c7, engine: "prod", dialect: "c7" })
    expect(await screen.findAllByRole("button", { name: /^Retry job \(Job at / })).toHaveLength(2)
    expect(screen.getByRole("button", { name: /^Assess/ })).toBeTruthy()
    expect(screen.getAllByRole("button", { name: /^More actions/ })).toHaveLength(2)
  })
})
