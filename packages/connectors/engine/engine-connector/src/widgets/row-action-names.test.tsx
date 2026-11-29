// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { formatClock } from "@miragon/pulse-ui"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { HistoryTimelineData, IncidentInstance, JobPanelData } from "../view-models.js"
import { EngineHealthVerdict } from "./engine-health.js"
import { DEGRADED } from "./engine-health.test-support.js"
import { HistoryTimelineWidget } from "./history-timeline.js"
import { VariablesTable } from "./instance-sections.js"
import { JobPanelWidget } from "./job-panel.js"
import {
  FAILED_JOB_INCIDENT,
  Seeded,
  adminActions,
  installWritePathHarness,
  instance,
  renderInstance,
} from "./write-path.test-support.js"

// F112 (#696): the variable edit's entry had no accessible name, and a row's actions had the same
// name in every row ("Edit", "Retry", "More actions for this incident", a hand-off's icon), so a
// screen reader's list of buttons could not tell them apart. Each names its row now, its own words
// first (WCAG 2.5.3: the visible label leads the name), in English and German: also where two rows
// share their activity (a job's menu, two slow steps' hand-offs).

installWritePathHarness()

const RENDER = { timeout: 15_000 }

const names = (buttons: HTMLElement[]) => buttons.map((b) => b.getAttribute("aria-label"))

function renderVariables(locale?: string) {
  render(
    <TestViewHost tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: adminActions() }} locale={locale}>
      <VariablesTable
        variables={{
          amount: { value: 42, type: "Integer" },
          note: { value: "ok", type: "String" },
        }}
        instanceId="pi-1"
        engine="prod"
      />
    </TestViewHost>,
  )
}

describe("a variable's edit names its variable (F112)", RENDER, () => {
  it("names each row's Edit, and the entry, Save and cancel of the one it opens", async () => {
    renderVariables()
    const edits = await screen.findAllByRole("button", { name: /^Edit / })
    expect(names(edits)).toEqual(["Edit amount", "Edit note"])
    fireEvent.click(edits[0])
    expect(screen.getByRole("textbox", { name: "Value of amount" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Save amount" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Cancel editing amount" })).toBeTruthy()
  })

  it("in German too", async () => {
    renderVariables("de")
    const edits = await screen.findAllByRole("button", { name: /bearbeiten$/ })
    expect(names(edits)).toEqual(["amount bearbeiten", "note bearbeiten"])
    fireEvent.click(edits[0])
    expect(screen.getByRole("textbox", { name: "Wert von amount" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "amount speichern" })).toBeTruthy()
  })
})

const job = (
  id: string,
  activityId: string,
  activityName: string | null = null,
): JobPanelData["jobs"][number] => ({
  id,
  processInstanceId: `pi-${id}`,
  processDefinitionKey: "invoice",
  processDefinitionId: "invoice:1:abc",
  processDefinitionName: null,
  activityId,
  activityName,
  retries: 0,
  exceptionMessage: "Card declined",
  dueDate: null,
  suspended: false,
  priority: 0,
  createTime: "2026-06-11T08:00:00.000Z",
})

const SECOND: IncidentInstance = {
  ...FAILED_JOB_INCIDENT,
  id: "inc-2",
  activityId: "ship",
  activityName: "Ship order",
  recovery: { action: "retry-job", jobId: "job-2" },
}

function renderJobs(jobs: JobPanelData["jobs"], locale?: string) {
  render(
    <TestViewHost tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: adminActions() }} locale={locale}>
      <JobPanelWidget
        data={{
          totalCount: jobs.length,
          allCount: jobs.length,
          failedCount: jobs.length,
          fetchedAt: "2026-10-26T08:00:00.000Z",
          jobs,
          filters: {},
          engineId: "prod",
        }}
        engine="prod"
      />
    </TestViewHost>,
  )
}

describe("a row's actions name their row (F112)", RENDER, () => {
  it("a job's Retry names its job", async () => {
    renderJobs([job("j1", "chargeCard"), job("j2", "shipOrder")])
    const retries = await screen.findAllByRole("button", { name: /^Retry job/ })
    expect(names(retries)).toEqual([
      "Retry job (Job at chargeCard, instance pi-j1)",
      "Retry job (Job at shipOrder, instance pi-j2)",
    ])
  })

  it("an incident's remedy and menu name their incident", async () => {
    renderInstance(
      Seeded,
      instance({ incidents: [FAILED_JOB_INCIDENT, SECOND], incidentCount: 2, openTasks: [] }),
      {},
    )
    const first = await screen.findByRole("row", { name: /Charge card/ })
    const second = screen.getByRole("row", { name: /Ship order/ })
    const retryOf = (row: HTMLElement) => within(row).findByRole("button", { name: /^Retry/ })
    const [one, two] = await Promise.all([retryOf(first), retryOf(second)])
    expect(one.getAttribute("aria-label")).toBe(`Retry (${first.getAttribute("aria-label")})`)
    expect(two.getAttribute("aria-label")).toBe(`Retry (${second.getAttribute("aria-label")})`)
    expect(one.getAttribute("aria-label")).not.toBe(two.getAttribute("aria-label"))
  })

  it("a hand-off's icon at a row's end names its row", async () => {
    render(
      <TestViewHost tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: adminActions() }}>
        <EngineHealthVerdict data={DEGRADED} engine="default" />
      </TestViewHost>,
    )
    const fixes = await screen.findAllByRole("button", { name: /^Plan a fix in chat/ })
    const rows = screen.getAllByRole("row", { name: /^Failures at / })
    expect(names(fixes)).toEqual(
      rows.map((row) => `Plan a fix in chat (${row.getAttribute("aria-label")})`),
    )
  })
})

/** Two slow steps of one activity, the loop's two passes, beside a quick one. */
const LOOPED: HistoryTimelineData = {
  processInstance: {
    id: "pi-1",
    processDefinitionKey: "invoice",
    processDefinitionName: "Invoice",
    startTime: "2026-01-01T10:00:00.000Z",
    endTime: "2026-01-01T10:05:00.000Z",
    durationInMillis: 300_000,
    state: "COMPLETED",
  },
  activities: [
    ["a1", "10:00:00", 2_000],
    ["a2", "10:00:02", 120_000],
    ["a3", "10:02:02", 120_000],
  ].map(([id, time, durationInMillis]) => ({
    id: String(id),
    activityId: id === "a1" ? "check" : "review",
    activityName: id === "a1" ? "Check invoice" : "Review invoice",
    activityType: "userTask",
    startTime: `2026-01-01T${String(time)}.000Z`,
    endTime: "2026-01-01T10:05:00.000Z",
    durationInMillis: Number(durationInMillis),
    assignee: null,
    taskId: null,
  })),
  totalActivities: 3,
  incidentActivityIds: null,
  engineId: "default",
}

const started = (id: string) =>
  formatClock(LOOPED.activities.find((step) => step.id === id)!.startTime)

describe("two rows of one activity still differ (F112)", RENDER, () => {
  it("names a job's menu by its row, as its Retry: two jobs at one activity differ", async () => {
    renderJobs([job("j1", "chargeCard", "Charge card"), job("j2", "chargeCard", "Charge card")])
    const menus = await screen.findAllByRole("button", { name: /^More actions/ })
    expect(names(menus)).toEqual([
      "More actions (Job at Charge card, instance pi-j1)",
      "More actions (Job at Charge card, instance pi-j2)",
    ])
  })

  it("in German too", async () => {
    renderJobs(
      [job("j1", "chargeCard", "Charge card"), job("j2", "chargeCard", "Charge card")],
      "de",
    )
    const menus = await screen.findAllByRole("button", { name: /^Weitere Aktionen/ })
    expect(names(menus)).toEqual([
      "Weitere Aktionen (Job bei Charge card, Instanz pi-j1)",
      "Weitere Aktionen (Job bei Charge card, Instanz pi-j2)",
    ])
  })

  it("names a slow step's hand-off by its activity and its start: two passes differ", () => {
    render(
      <TestViewHost>
        <HistoryTimelineWidget data={LOOPED} processInstanceId="pi-1" engine="default" />
      </TestViewHost>,
    )
    const explains = screen.getAllByRole("button", { name: /^Explain duration in chat/ })
    expect(names(explains)).toEqual([
      `Explain duration in chat (Review invoice, started ${started("a2")})`,
      `Explain duration in chat (Review invoice, started ${started("a3")})`,
    ])
  })

  it("in German too", () => {
    render(
      <TestViewHost locale="de">
        <HistoryTimelineWidget data={LOOPED} processInstanceId="pi-1" engine="default" />
      </TestViewHost>,
    )
    const explains = screen.getAllByRole("button", { name: /^Dauer im Chat erklären/ })
    expect(names(explains)).toEqual([
      `Dauer im Chat erklären (Review invoice, gestartet ${started("a2")})`,
      `Dauer im Chat erklären (Review invoice, gestartet ${started("a3")})`,
    ])
  })
})
