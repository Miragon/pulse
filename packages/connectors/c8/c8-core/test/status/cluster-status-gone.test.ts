import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import { ClusterJudgements } from "../../src/status/cluster-judgements.js"
import { ClusterStatus } from "../../src/status/cluster-status.js"
import { IncidentScans } from "../../src/status/incident-scans.js"
import { StatusReads } from "../../src/status/status-reads.js"
import {
  FakeCamundaRest,
  page,
  problem,
  type RestRoute,
  searchOf,
  TOPOLOGY,
} from "../support/fake-transport.js"
import { definition, incident as incidentRow } from "../support/rows.js"
import {
  goneIncident,
  incident,
  OPTIONS,
  processOf,
  THRESHOLDS,
  worldRuntime,
} from "../support/status-rows.js"

const KEPT = incidentRow("7", { creationTime: "2026-11-05T10:00:02.000Z" })

const GONE = incidentRow("8", {
  processDefinitionKey: "404",
  processInstanceKey: "201",
  elementId: "Label",
  errorType: "IO_MAPPING_ERROR",
  errorMessage: "no variable found for name 'label'",
  tenantId: "<default>",
})

const counted = (body: string) => searchOf(body).page.limit === 0

function clusterRoutes(scanned: readonly unknown[]): RestRoute[] {
  return [
    TOPOLOGY,
    { route: "POST /process-definitions/search", answer: page([definition("100", "order", 4)]) },
    {
      route: "POST /process-definitions/statistics/process-instances",
      answer: {
        items: [
          {
            processDefinitionId: "order",
            activeInstancesWithoutIncidentCount: 0,
            activeInstancesWithIncidentCount: 2,
          },
        ],
      },
    },
    { route: "POST /incidents/search", when: counted, answer: page([], { totalItems: 2 }) },
    { route: "POST /incidents/search", answer: page(scanned) },
    { route: "GET /process-definitions/100", answer: definition("100", "order", 4) },
    { route: "GET /process-definitions/404", answer: problem(404, "NOT_FOUND", "gone") },
    { route: "POST /jobs/search", answer: page([], { totalItems: 0 }) },
    { route: "POST /user-tasks/search", answer: page([], { totalItems: 0 }) },
  ]
}

function statusOver(camunda: FakeCamundaRest, keys: readonly string[] = []) {
  const runtime = C8Runtime.over(camunda, { wordsOf: () => ({ message: "failed" }) })
  return ClusterStatus.read(StatusReads.over(runtime), { keys, thresholds: THRESHOLDS }, OPTIONS)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's status with an open incident of a version the cluster no longer answers", () => {
  test("groups it under its own process, so the groups sum to the total, and gives it a finding", async () => {
    const status = await statusOver(new FakeCamundaRest(clusterRoutes([KEPT, GONE])))

    expect(status).toMatchObject({ status: "warning", rootIncidentsTotal: 2 })
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
    expect(status.incidents).toEqual([
      {
        processDefinitionKey: "order",
        activityId: "Charge",
        type: "JOB_NO_RETRIES",
        message: "Card expired",
        count: 1,
        firstAt: "2026-11-05T10:00:02.000Z",
        lastAt: "2026-11-05T10:00:02.000Z",
        processInstanceIds: ["200"],
      },
      {
        processDefinitionKey: "order",
        activityId: "Label",
        type: "IO_MAPPING_ERROR",
        message: "no variable found for name 'label'",
        count: 1,
        firstAt: "2026-11-05T10:00:00.000Z",
        lastAt: "2026-11-05T10:00:00.000Z",
        processInstanceIds: ["201"],
      },
    ])
    expect(status.incidents.reduce((sum, { count }) => sum + count, 0)).toBe(2)
    expect(status.findings.map(({ message }) => message)).toEqual([
      "1 IO_MAPPING_ERROR incident at order/Label: no variable found for name 'label'",
      "1 JOB_NO_RETRIES incident at order/Charge: Card expired",
    ])
  })

  test("groups it in the tenant its incident names", async () => {
    const north = { ...GONE, tenantId: "north" }

    const status = await statusOver(new FakeCamundaRest(clusterRoutes([KEPT, north])))

    expect(status.incidents.map(({ activityId, tenantId }) => [activityId, tenantId])).toEqual([
      ["Charge", undefined],
      ["Label", "north"],
    ])
  })

  test("groups it where a status names its process, each process's scan merged", () => {
    const [first, second, gone] = [incident(1), incident(2), goneIncident(3)]

    expect(
      IncidentScans.merged([
        { items: [first], truncated: false, gone: [gone] },
        { items: [second], truncated: false },
      ]),
    ).toEqual({ items: [first, second], truncated: false, gone: [gone] })
  })

  test("counts one of a process the list lacks at least, as its group counts it", () => {
    const judged = ClusterJudgements.judge(
      {
        definitions: [processOf("pulse-order", { running: 1, incidents: 1 })],
        keys: [],
        incidents: [incident(1), goneIncident(2, { process: "pulse-label", elementId: "label" })],
        thresholds: THRESHOLDS,
      },
      OPTIONS,
    )

    expect(judged.counts).toMatchObject({ openRootIncidents: 2, atLeast: true })
    expect(
      judged.groups.map(({ processDefinitionKey, count }) => [processDefinitionKey, count]),
    ).toEqual([
      ["pulse-order", 1],
      ["pulse-label", 1],
    ])
  })

  test("says how many of the total a cut scan loaded, those of versions gone among them", async () => {
    const reads = {
      runtime: worldRuntime(),
      definitions: () =>
        Promise.resolve([processOf("pulse-order", { running: 2, incidents: 1500 })]),
      scan: () =>
        Promise.resolve({
          items: Array.from({ length: 600 }, (_, n) => incident(n)),
          gone: Array.from({ length: 400 }, (_, n) => goneIncident(600 + n)),
          truncated: true,
        }),
      countJobs: () => Promise.resolve({ count: 0 }),
      countTasks: () => Promise.resolve({ count: 0 }),
    }

    const status = await ClusterStatus.read(reads, { keys: [], thresholds: THRESHOLDS }, OPTIONS)

    expect(status.truncated).toEqual(["incidents: 1000 of 1500 loaded"])
  })
})
