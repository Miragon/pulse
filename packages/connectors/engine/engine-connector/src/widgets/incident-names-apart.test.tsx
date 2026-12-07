// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { formatClock } from "@miragon/pulse-ui"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_ACTIVITY_INCIDENTS_DATA, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import type {
  ClusterDetailData,
  IncidentInstance,
  IncidentRootCause,
  ProcessIncidentsData,
} from "../view-models.js"
import { ClusterDetailWidget } from "./cluster-detail.js"
import { ActivityIncidentList } from "./process-incidents/list.js"
import {
  FAILED_JOB_INCIDENT,
  Seeded,
  adminActions,
  installWritePathHarness,
  instance,
  renderInstance,
} from "./write-path.test-support.js"

// #838 (from #696): two failed jobs of one multi-instance activity in one instance are two
// incidents of one instance at one element. The incident tables named them alike (by instance
// always, by element within one minute), and so did their Retry and their menu, which name their
// row (F112); the cause's list named them alike by their instance. Where two rows of one list would
// share a name, each leads with the short id of the incident it opens and copies now.

installWritePathHarness()

const RENDER = { timeout: 15_000 }

const names = (elements: HTMLElement[]) => elements.map((e) => e.getAttribute("aria-label"))

const FIRST = "5f0ce78e-0d6a-11ef-9c1a-0242ac120002"
const SECOND = "6a7b2c1d-0d6a-11ef-9c1a-0242ac120002"
const THIRD = "7c8d9e0f-0d6a-11ef-9c1a-0242ac120002"

/** A failed job's incident of LEA-1 at `activityName`, in the minute after 8:00. */
const failed = (id: string, activityName: string, second = "12"): IncidentInstance => ({
  ...FAILED_JOB_INCIDENT,
  id,
  businessKey: "LEA-1",
  activityId: activityName.replace(" ", ""),
  activityName,
  incidentTimestamp: `2026-06-11T08:00:${second}.000Z`,
  recovery: { action: "retry-job", jobId: `job-${id}` },
})

/** The minute of `failed`, as the rows say it in the locale the last render set. */
const minute = () => formatClock("2026-06-11T08:00:12.000Z", { seconds: false })

/** A copy at a call activity of the root `root`, which the read found where `cause` names it. */
const copy = (root: string, cause: IncidentRootCause | null): IncidentInstance => ({
  ...failed(`copy-of-${root}`, "Call billing"),
  incidentType: "failedJob",
  incidentMessage: null,
  rootIncidentId: root,
  rootCause: cause,
  recovery: { action: "none" },
})

const incidentRows = () => screen.findAllByRole("row", { name: /^Incident / })

describe("an instance's incidents read apart (#838)", RENDER, () => {
  it("names two incidents at one element in one minute by their short ids, their actions too", async () => {
    const incidents = [failed(FIRST, "Charge card"), failed(SECOND, "Charge card", "51")]
    renderInstance(
      Seeded,
      instance({
        incidents: [...incidents, failed(THIRD, "Ship order")],
        incidentCount: 3,
        openTasks: [],
      }),
      {},
    )
    const rows = await incidentRows()
    const time = minute()
    expect(names(rows)).toEqual([
      `Incident 5f0ce78e… at Charge card, ${time}`,
      `Incident 6a7b2c1d… at Charge card, ${time}`,
      `Incident at Ship order, ${time}`,
    ])
    const retries = await Promise.all(
      rows.map((row) => within(row).findByRole("button", { name: /^Retry/ })),
    )
    expect(names(retries)).toEqual(names(rows).map((row) => `Retry (${row})`))
  })

  it("names two copies of a called instance's incidents by the short id of the root each opens", async () => {
    const cause = (incidentId: string): IncidentRootCause => ({
      incidentId,
      message: "Card declined",
      activityId: "chargeCard",
      activityName: "Charge card",
      processInstanceId: "c0ffee00-0d6a-11ef-9c1a-0242ac120002",
    })
    const incidents = [
      copy(FIRST, cause(FIRST)),
      copy(SECOND, cause(SECOND)),
      copy(THIRD, null),
      copy("8d9e0f1a-0d6a-11ef-9c1a-0242ac120002", null),
    ]
    renderInstance(Seeded, instance({ incidents, incidentCount: 4, openTasks: [] }), {})
    const time = minute()
    expect(names(await incidentRows())).toEqual([
      `Incident 5f0ce78e… at Charge card in the called instance c0ffee00…, ${time}`,
      `Incident 6a7b2c1d… at Charge card in the called instance c0ffee00…, ${time}`,
      `Incident 7c8d9e0f… in a called instance, ${time}`,
      `Incident 8d9e0f1a… in a called instance, ${time}`,
    ])
  })
})

const LEASING: ProcessIncidentsData = {
  processDefinitionKey: "leasing",
  processDefinitionName: "Leasing",
  diagramVersion: 2,
  diagramDefinitionId: null,
  cockpitUrl: null,
  runningInstances: 9,
  incidentCount: 3,
  failedJobs: 3,
  totalActivityCount: 1,
  affectedDiagramActivityCount: 1,
  latestIncident: "2026-06-11T08:00:51.000Z",
  activities: [
    {
      activityId: "chargeCard",
      activityName: "Charge card",
      representativeMessage: "Card declined",
      incidentCount: 3,
      firstSeen: null,
      latestIncident: "2026-06-11T08:00:51.000Z",
    },
  ],
  siblingsWithIncidents: null,
  fetchedAt: "2026-06-11T08:05:00.000Z",
  engineVendor: "CIB seven",
  engineId: "prod",
}

/** The activity's incidents by instance: LEA-1's two failed jobs, and one of LEA-2. */
async function renderByActivity(locale?: string) {
  const incidents = [
    failed(FIRST, "Charge card"),
    { ...failed(SECOND, "Charge card"), incidentTimestamp: "2026-06-11T08:40:00.000Z" },
    { ...failed(THIRD, "Charge card"), processInstanceId: "pi-2", businessKey: "LEA-2" },
  ]
  const feed = () => ({
    processDefinitionKey: "leasing",
    activityId: "chargeCard",
    incidents,
    totalCount: incidents.length,
    next: null,
    engineId: "prod",
  })
  render(
    <TestViewHost
      tools={{
        [ENGINE_ACTIVITY_INCIDENTS_DATA]: feed,
        [ENGINE_WIDGET_ACTIONS_DATA]: adminActions(),
      }}
      locale={locale}
    >
      <ActivityIncidentList data={LEASING} processDefinitionKey="leasing" engine="prod" />
    </TestViewHost>,
  )
  fireEvent.click(screen.getByText("Charge card"))
  return names(await incidentRows())
}

describe("a process's incidents by activity read apart (#838)", RENDER, () => {
  it("names two incidents of one instance by their short ids, however far apart in time", async () => {
    expect(await renderByActivity()).toEqual([
      "Incident 5f0ce78e… of instance LEA-1",
      "Incident 6a7b2c1d… of instance LEA-1",
      "Incident of instance LEA-2",
    ])
  })

  it("in German too", async () => {
    expect(await renderByActivity("de")).toEqual([
      "Incident 5f0ce78e… der Instanz LEA-1",
      "Incident 6a7b2c1d… der Instanz LEA-1",
      "Incident der Instanz LEA-2",
    ])
  })
})

const row = (incidentId: string, processInstanceId: string, businessKey: string | null) => ({
  incidentId,
  processInstanceId,
  businessKey,
  processDefinitionKey: "leasing",
  processDefinitionName: null,
  incidentTimestamp: "2026-06-11T08:00:12.000Z",
})

const CAUSE: ClusterDetailData = {
  activityId: "chargeCard",
  activityName: "Charge card",
  incidentType: "failedJob",
  messageSignature: "card declined",
  incidentCount: 4,
  scannedIncidentCount: 4,
  lastHourCount: 4,
  firstSeen: "2026-06-11T08:00:12.000Z",
  latestIncident: "2026-06-11T08:00:12.000Z",
  processDefinitionKeys: ["leasing"],
  process: { processDefinitionKey: "leasing" },
  representativeMessage: "Card declined",
  incidents: [
    row(FIRST, "pi-1", "LEA-1"),
    row(SECOND, "pi-1", "LEA-1"),
    row(THIRD, "pi-2", "LEA-2"),
    // Reported without an incident id: they open and copy nothing, so they carry no name.
    row("", "pi-3", "LEA-3"),
    { ...row("", "pi-3", "LEA-3"), incidentTimestamp: "2026-06-11T08:00:13.000Z" },
  ],
  totalMatching: 5,
  fetchedAt: "2026-06-11T08:05:00.000Z",
  engineId: "prod",
}

function renderCause(locale?: string) {
  render(
    <TestViewHost tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: adminActions() }} locale={locale}>
      <ClusterDetailWidget
        data={CAUSE}
        engine="prod"
        activityId="chargeCard"
        incidentType="failedJob"
        messageSignature="card declined"
      />
    </TestViewHost>,
  )
  return incidentRows()
}

describe("the incidents of one cause read apart (#838)", RENDER, () => {
  it("names two incidents of one instance by their short ids; the rest keep their instance", async () => {
    expect(names(await renderCause())).toEqual([
      "Incident 5f0ce78e… of instance LEA-1",
      "Incident 6a7b2c1d… of instance LEA-1",
      "Incident of instance LEA-2",
    ])
    expect(screen.getAllByText("LEA-3")).toHaveLength(2)
  })

  it("in German too", async () => {
    expect(names(await renderCause("de")).slice(0, 2)).toEqual([
      "Incident 5f0ce78e… der Instanz LEA-1",
      "Incident 6a7b2c1d… der Instanz LEA-1",
    ])
  })
})
