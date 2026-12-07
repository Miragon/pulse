// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"
import { formatClock } from "@miragon/pulse-ui"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type { HistoryTimelineData, JobPanelData } from "../view-models.js"
import { HistoryTimelineWidget } from "./history-timeline.js"
import { JobPanelWidget } from "./job-panel.js"
import { adminActions, installWritePathHarness } from "./write-path.test-support.js"

// #838 (from #696): two failed jobs of one multi-instance activity in one instance shared their
// row's name, and so did the actions at their end; two slow steps of one activity started in the
// same second shared their hand-off's. Where two rows of one list would share a name, each adds its
// own short id; every other row keeps its name.

installWritePathHarness()

const RENDER = { timeout: 15_000 }

const names = (elements: HTMLElement[]) => elements.map((e) => e.getAttribute("aria-label"))

const job = (id: string, activityName: string): JobPanelData["jobs"][number] => ({
  id,
  processInstanceId: "pi-1",
  processDefinitionKey: "invoice",
  processDefinitionId: "invoice:1:abc",
  processDefinitionName: null,
  activityId: activityName.replace(" ", ""),
  activityName,
  retries: 0,
  exceptionMessage: "Card declined",
  dueDate: null,
  suspended: false,
  priority: 0,
  createTime: "2026-06-11T08:00:00.000Z",
})

/** Two jobs of one multi-instance activity in one instance, beside one of another activity. */
const JOBS = [
  job("5f0ce78e-0d6a-11ef-9c1a-0242ac120002", "Charge card"),
  job("6a7b2c1d-0d6a-11ef-9c1a-0242ac120002", "Charge card"),
  job("7c8d9e0f-0d6a-11ef-9c1a-0242ac120002", "Ship order"),
]

function renderJobs(locale?: string) {
  render(
    <TestViewHost tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: adminActions() }} locale={locale}>
      <JobPanelWidget
        data={{
          totalCount: JOBS.length,
          allCount: JOBS.length,
          failedCount: JOBS.length,
          fetchedAt: "2026-10-26T08:00:00.000Z",
          jobs: JOBS,
          filters: {},
          engineId: "prod",
        }}
        engine="prod"
      />
    </TestViewHost>,
  )
}

describe("two failed jobs of one activity in one instance read apart (#838)", RENDER, () => {
  it("names each of the two by its short id, its retry and its menu too; the third keeps its name", async () => {
    renderJobs()
    const retries = await screen.findAllByRole("button", { name: /^Retry job/ })
    const rows = [
      "Job 5f0ce78e… at Charge card, instance pi-1",
      "Job 6a7b2c1d… at Charge card, instance pi-1",
      "Job at Ship order, instance pi-1",
    ]
    expect(names(screen.getAllByRole("row", { name: /^Job / }))).toEqual(rows)
    expect(names(retries)).toEqual(rows.map((row) => `Retry job (${row})`))
    expect(names(screen.getAllByRole("button", { name: /^More actions/ }))).toEqual(
      rows.map((row) => `More actions (${row})`),
    )
  })

  it("in German too", async () => {
    renderJobs("de")
    await screen.findAllByRole("button", { name: /^Weitere Aktionen/ })
    expect(names(screen.getAllByRole("row", { name: /^Job / }))).toEqual([
      "Job 5f0ce78e… bei Charge card, Instanz pi-1",
      "Job 6a7b2c1d… bei Charge card, Instanz pi-1",
      "Job bei Ship order, Instanz pi-1",
    ])
  })
})

type Step = HistoryTimelineData["activities"][number]

/** A slow step of one instance, its activity instance's id `id` (null: a cluster names none). */
const step = (id: string | null, activityId: string, time: string): Step => ({
  id,
  activityId,
  activityName: activityId === "check" ? "Check invoice" : "Review invoice",
  activityType: "userTask",
  startTime: `2026-01-01T${time}.000Z`,
  endTime: "2026-01-01T10:05:00.000Z",
  durationInMillis: 120_000,
  assignee: null,
  taskId: null,
})

function timeline(activities: Step[]): HistoryTimelineData {
  return {
    processInstance: {
      id: "pi-1",
      processDefinitionKey: "invoice",
      processDefinitionName: "Invoice",
      startTime: "2026-01-01T10:00:00.000Z",
      endTime: "2026-01-01T10:05:00.000Z",
      durationInMillis: 300_000,
      state: "COMPLETED",
    },
    activities,
    totalActivities: activities.length,
    incidentActivityIds: null,
    engineId: "default",
  }
}

/** Two passes of one multi-instance activity started in the same second, beside one of another. */
const SAME_SECOND = [
  step("review:5f0ce78e-0d6a-11ef-9c1a-0242ac120002", "review", "10:00:02"),
  step("review:6a7b2c1d-0d6a-11ef-9c1a-0242ac120002", "review", "10:00:02"),
  step("check:7c8d9e0f-0d6a-11ef-9c1a-0242ac120002", "check", "10:00:02"),
  { ...step("quick", "check", "10:00:00"), durationInMillis: 2_000 },
]

function explainsOf(data: HistoryTimelineData, locale?: string) {
  render(
    <TestViewHost locale={locale}>
      <HistoryTimelineWidget data={data} processInstanceId="pi-1" engine="default" />
    </TestViewHost>,
  )
  return names(screen.getAllByRole("button", { name: /^(Explain duration|Dauer)/ }))
}

describe("two slow steps of one activity started in the same second read apart (#838)", () => {
  // In the locale the last render set, as the view formats it.
  const at = () => formatClock("2026-01-01T10:00:02.000Z")

  it("names each of the two by its own short id; the third keeps its activity and start", () => {
    const explains = explainsOf(timeline(SAME_SECOND))
    const time = at()
    expect(explains).toEqual([
      `Explain duration in chat (Review invoice 5f0ce78e…, started ${time})`,
      `Explain duration in chat (Review invoice 6a7b2c1d…, started ${time})`,
      `Explain duration in chat (Check invoice, started ${time})`,
    ])
  })

  it("in German too", () => {
    const explains = explainsOf(timeline(SAME_SECOND), "de")
    const time = at()
    expect(explains.slice(0, 2)).toEqual([
      `Dauer im Chat erklären (Review invoice 5f0ce78e…, gestartet ${time})`,
      `Dauer im Chat erklären (Review invoice 6a7b2c1d…, gestartet ${time})`,
    ])
  })

  it("a cluster's steps, which name no activity instance, by their row", () => {
    const cluster = SAME_SECOND.map((entry) => ({ ...entry, id: null }))
    const explains = explainsOf({ ...timeline(cluster), newestSteps: true })
    const time = at()
    expect(explains.slice(0, 2)).toEqual([
      `Explain duration in chat (Review invoice, started ${time}, row 1)`,
      `Explain duration in chat (Review invoice, started ${time}, row 2)`,
    ])
  })
})
