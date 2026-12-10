/**
 * The open incidents of a version a Camunda 8 cluster no longer answers (owner decision 25 of
 * #841): c8-core's scan holds them apart (`gone`), each under its own process with its version
 * unknown, and every surface over the scan counts them alike, so none counts below the judgement
 * beside it. Over the kit's fake world (pulse-order and pulse-label each with one open incident),
 * the scan of each read holds two such incidents more: one of pulse-order at another element, and
 * one of pulse-retired, a process the list lacks. `engine_status`, the web app's verdict feed and
 * the chat's overview, health, incidents, process and cause then count, group and list them as one.
 */

import { describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  IncidentId,
  type IncidentFilter,
  InstanceId,
  IsoTimestamp,
} from "@miragon/pulse-engine-core"
import type * as Judgement from "../../lib/engine/cluster-judgement.js"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

/** An open incident of a version the cluster answers with its 404, as c8-core's scan holds it. */
function gone(n: number, bpmnProcessId: string, elementId: string, createdAt: string) {
  return {
    id: IncidentId(String(2_251_799_813_690_000 + n)),
    instanceId: InstanceId(String(2_251_799_813_680_000 + n)),
    definition: {
      id: DefinitionId(String(2_251_799_813_685_300 + n)),
      bpmnProcessId: BpmnProcessId(bpmnProcessId),
      tenantId: null,
    },
    elementId: ElementId(elementId),
    type: "failedTask",
    message: `Version ${String(n)} is gone`,
    createdAt: IsoTimestamp(createdAt),
  }
}

/** pulse-order's, newer than the world's own, and pulse-retired's, which the list lacks. */
const GONE = [
  gone(1, "pulse-order", "Activity_ReserveStock", "2026-10-21T09:00:00.000Z"),
  gone(2, "pulse-retired", "Activity_Archive", "2026-10-21T08:30:00.000Z"),
]

/** Whether `incident` is of the scan `filter` asks for: a process, an element and a type. */
const isOf = (filter: IncidentFilter) => (incident: (typeof GONE)[number]) =>
  (filter.bpmnProcessId === undefined ||
    filter.bpmnProcessId === incident.definition.bpmnProcessId) &&
  (filter.elementId === undefined || filter.elementId === incident.elementId) &&
  (filter.type === undefined || filter.type === incident.type)

vi.mock("../../lib/engine/cluster-judgement.js", async (importOriginal) => {
  const actual = await importOriginal<typeof Judgement>()
  return {
    ...actual,
    walkClusterIncidents: async (...args: Parameters<typeof actual.walkClusterIncidents>) => {
      const scan = await actual.walkClusterIncidents(...args)
      const held = GONE.filter(isOf(args[1]))
      return held.length === 0 ? scan : { ...scan, gone: held }
    },
  }
})

type Row = Record<string, unknown>

describe("an open incident of a version the cluster no longer answers", () => {
  it("counts in the status, the verdict and the overview's health, processes and incidents alike", async () => {
    const server = clusterServer(() => worldRuntime())
    const [status, verdict, overview, health, incidents] = await Promise.all([
      server.call(ENGINE_STATUS),
      server.call(ENGINE_SCREEN_VERDICT_DATA),
      server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
      server.call(ENGINE_HEALTH_DATA),
      server.call(ENGINE_INCIDENTS_DATA),
    ])

    expect(status).toMatchObject({ status: "warning", rootIncidentsTotal: 4 })
    const groups = status.incidents as Row[]
    expect(groups.reduce((sum, { count }) => sum + Number(count), 0)).toBe(4)
    expect(verdict).toMatchObject({ status: "warning" })
    expect(overview).toMatchObject({
      summary: { totalIncidents: 4, totalIncidentsAtLeast: true },
    })
    expect(health).toMatchObject({
      status: "warning",
      summary: { totalIncidents: 4, affectedDefinitions: 3, affectedActivities: 4 },
    })
    const causes = health.clusters as Row[]
    expect(causes.map(({ activityId, incidentCount }) => [activityId, incidentCount])).toEqual(
      expect.arrayContaining([
        ["Activity_ReserveStock", 1],
        ["Activity_Archive", 1],
      ]),
    )
    expect(incidents).toMatchObject({ totalCount: 4, totalCountAtLeast: true, processCount: 3 })
    const cards = incidents.processes as (Row & { activities: Row[] })[]
    const order = cards.find(({ processDefinitionKey }) => processDefinitionKey === "pulse-order")
    expect(order).toMatchObject({ incidentCount: 2, scannedIncidentCount: 2, latestVersion: 2 })
    expect(order?.activities.map(({ activityId }) => activityId)).toEqual([
      "Activity_ReserveStock",
      "Activity_ChargePayment",
    ])
    expect(cards).toContainEqual(
      expect.objectContaining({
        processDefinitionKey: "pulse-retired",
        latestVersion: null,
        runningInstances: null,
        incidentCount: 1,
        incidentCountAtLeast: true,
      }),
    )
  })

  it("is a row of its cause, as the overview's cause counts it, and counts in its process", async () => {
    const server = clusterServer(() => worldRuntime())
    const [cause, process] = await Promise.all([
      server.call(ENGINE_CLUSTER_DETAIL_DATA, {
        activityId: "Activity_ReserveStock",
        incidentType: "failedTask",
      }),
      server.call(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: "pulse-order" }),
    ])

    expect(cause).toMatchObject({
      incidentCount: 1,
      scannedIncidentCount: 1,
      processDefinitionKeys: ["pulse-order"],
      incidents: [
        {
          incidentId: GONE[0]?.id,
          processDefinitionKey: "pulse-order",
          incidentTimestamp: GONE[0]?.createdAt,
        },
      ],
    })
    expect(process).toMatchObject({
      incidentCount: 2,
      latestIncident: GONE[0]?.createdAt,
    })
  })
})
