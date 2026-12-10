/**
 * The cause list over a cluster's open incidents of a version it no longer answers (owner decision
 * 25 of #841; #671, slice S5): c8-core's scan holds them apart (`gone`), each under its own process
 * with its version unknown, and the cause list counts, groups and lists them as `engine_status`
 * groups them and the cockpit's cause view lists them, so neither the model's cause list nor its
 * feed counts below the status beside it, and a cause of such incidents alone counts them at its
 * element instead of an exact 0. Over the kit's fake world (pulse-order and pulse-label each with
 * one open incident), each scan holds two such incidents more, as cluster-gone-versions.test.ts
 * plants them: one of pulse-order at another element, and one of pulse-retired, a process the list
 * lacks.
 */

import { describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  IncidentCauses,
  IncidentId,
  type IncidentFilter,
  InstanceId,
  IsoTimestamp,
} from "@miragon/pulse-engine-core"
import type { CauseListData } from "@miragon/pulse-screens"
import type * as Judgement from "../lib/engine/cluster-judgement.js"
import { worldRuntime } from "../data/cluster-incidents.test-support.js"
import {
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_SCREEN_CAUSES_DATA,
  ENGINE_STATUS,
} from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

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
    type: "JOB_NO_RETRIES",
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

vi.mock("../lib/engine/cluster-judgement.js", async (importOriginal) => {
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

/** The cause list of a screen form. */
const causesOf = (form: Record<string, unknown>) => form.data as CauseListData

describe("the cause list of a cluster with an open incident of a version it no longer answers", () => {
  it("counts and groups it as the status does, under its process, its version left out", async () => {
    const server = clusterServer(() => worldRuntime())
    const [status, form, feed] = await Promise.all([
      server.call(ENGINE_STATUS),
      server.call(ENGINE_GET_SCREEN, { screen: "causes" }),
      server.call(ENGINE_SCREEN_CAUSES_DATA),
    ])
    const causes = causesOf(form)

    expect(status).toMatchObject({ rootIncidentsTotal: 4 })
    expect(causes.read).toMatchObject({ incidents: 4, complete: true })
    expect(causes.groups?.reduce((sum, { count }) => sum + count, 0)).toBe(4)
    expect(causes.totals).toMatchObject({ processes: 3, incidents: 4, incidentsAtLeast: true })
    const reserve = causes.groups?.find(({ elementId }) => elementId === "Activity_ReserveStock")
    expect(reserve).toMatchObject({ bpmnProcessId: "pulse-order", count: 1 })
    expect(reserve?.newest).toStrictEqual({
      incidentId: GONE[0]?.id,
      instanceId: GONE[0]?.instanceId,
      definitionId: GONE[0]?.definition.id,
      createdAt: GONE[0]?.createdAt,
    })
    expect(causes.processes).toContainEqual(
      expect.objectContaining({ bpmnProcessId: "pulse-retired", unlisted: true, incidents: 1 }),
    )
    expect(feed).toEqual(causes)
  })

  it("counts a cause of such incidents alone at its element, as the cockpit's cause view does", async () => {
    const server = clusterServer(() => worldRuntime())
    const cause = { activityId: "Activity_ReserveStock", incidentType: "JOB_NO_RETRIES" }
    const signature = IncidentCauses.signature(GONE[0]?.message ?? "")
    const [form, cockpit] = await Promise.all([
      server.call(ENGINE_GET_SCREEN, { screen: "causes", ...cause, messageSignature: signature }),
      server.call(ENGINE_CLUSTER_DETAIL_DATA, cause),
    ])
    const { cause: rows } = causesOf(form)

    expect(cockpit).toMatchObject({ incidentCount: 1 })
    expect(rows?.atElement).toStrictEqual({ count: 1 })
    expect(rows?.rows).toStrictEqual([
      expect.objectContaining({
        id: GONE[0]?.id,
        definition: { id: GONE[0]?.definition.id, bpmnProcessId: "pulse-order" },
      }),
    ])
  })
})
