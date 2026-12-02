/**
 * The same numbers on every surface (D2): a cause of a Camunda 8 cluster (#767, slice C7) counts
 * what the overview's cause, the incidents' breakdown of its card, `engine_status`'s incident group
 * and the model's incident list (`engine_get_screen` `incidents`, the web app's incident screen)
 * show of it over the same reads, and the web app's instance screen names the same cause for each
 * of its incidents; a process's incidents per activity count what `engine_activity_counts` and the
 * model's process screen (`engine_get_screen` `process`, the web app's process screen) draw raised
 * at each element. Over the engine contract's runtime of a cluster, the kit's fake world, and over
 * the answers of a real one, c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world
 * on camunda/camunda:8.10.9, recorded-cluster.test-support.ts), by each cause's message signature
 * and without: their two incidents, pulse-order's charge and pulse-label's label, which
 * pulse-dispatch's call activity waits for. Over those answers the process view's incidents of the
 * cause's element are the cause's rows in that process, each naming its instance by the business
 * key the web app's instance screen shows, and the cockpit opened at an incident by its id alone
 * opens its instance with it in focus, as the web app's instance screen shows it.
 * Two lower bounds no recording holds: a cause's count past its scan (1,000 incidents of one
 * element and type), and the process view's total of an element's incidents past their first page
 * where the cluster stopped counting, since the recorded world raises one incident at each element
 * and a page that holds every row reads no count. cluster-cause.test.ts and
 * cluster-activities.test.ts hold them over the fake runtime.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { IncidentListData, ProcessScreenData } from "@miragon/pulse-screens"
import {
  readCause,
  readIncidents,
  readOverview,
} from "../../lib/core-adapter/c8-cockpit-reads.test-support.js"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type {
  ActivityIncidentsData,
  ClusterDetailData,
  EngineHealthData,
  IncidentsDashboardData,
  InstanceDetailData,
  ProcessIncidentsData,
} from "../../view-models.js"
import type { InstanceScreenFeedData } from "../screens/instance-screen-data.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  closeRecordedClusters,
} from "./recorded-cluster.test-support.js"

const as = <T>(data: Record<string, unknown>) => data as unknown as T

describe("a cause of a Camunda 8 cluster: every surface's numbers", () => {
  it("counts what the overview's cause, the incidents' card and the model's incident list show", async () => {
    const server = clusterServer(() => worldRuntime())
    const [health, incidents, screen] = await Promise.all([
      server.call(ENGINE_HEALTH_DATA).then(as<EngineHealthData>),
      server.call(ENGINE_INCIDENTS_DATA).then(as<IncidentsDashboardData>),
      server.call(ENGINE_GET_SCREEN, { screen: "incidents" }),
    ])
    const { rows } = screen.data as IncidentListData
    expect(health.clusters).toHaveLength(2)
    for (const cause of health.clusters) {
      const { activityId, incidentType, messageSignature } = cause
      const view = as<ClusterDetailData>(
        await server.call(ENGINE_CLUSTER_DETAIL_DATA, {
          activityId,
          incidentType,
          messageSignature,
        }),
      )
      const breakdown = incidents.processes
        .flatMap(({ activities }) => activities)
        .filter((row) => row.activityId === activityId && row.incidentType === incidentType)
        .reduce((sum, row) => sum + row.scannedIncidentCount, 0)
      const listed = rows.filter((row) => row.elementId === activityId && row.type === incidentType)
      expect([view.incidentCount, view.scannedIncidentCount], cause.id).toEqual([
        cause.incidentCount,
        cause.scannedIncidentCount,
      ])
      expect([breakdown, listed.length], cause.id).toEqual([view.incidentCount, view.incidentCount])
      expect(view.incidents.map(({ incidentId }) => incidentId)).toEqual(listed.map(({ id }) => id))
      // The web app's instance screen names the same cause for the incident (its card's link).
      const instance = as<InstanceScreenFeedData>(
        await server.call(ENGINE_SCREEN_INSTANCE_DATA, {
          instance: view.incidents[0]?.processInstanceId,
        }),
      )
      expect(instance.causes).toContainEqual({
        incidentId: view.incidents[0]?.incidentId,
        activityId,
        incidentType,
        signature: messageSignature,
      })
    }
  })

  it.each(["pulse-order", "pulse-dispatch", "pulse-label"])(
    "%s: its incidents per activity are those raised at each element the screens draw",
    async (process) => {
      const server = clusterServer(() => worldRuntime())
      const [data, counts, latest] = await Promise.all([
        server.call(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: process }),
        server.call(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: process }),
        server.call(ENGINE_GET_SCREEN, { screen: "process", processDefinitionKey: process }),
      ])
      // The model's process screen draws one version: each version's, summed.
      const { versions } = latest.data as ProcessScreenData
      const screens = await Promise.all(
        versions.map(({ definition: { version } }) =>
          server.call(ENGINE_GET_SCREEN, {
            screen: "process",
            processDefinitionKey: process,
            version,
          }),
        ),
      )
      const groups = as<ProcessIncidentsData>(data).activities?.map(
        ({ activityId, incidentCount }) => [activityId, incidentCount] as const,
      )
      const raised = (counts.activities as Array<{ activityId: string; incidents: number }>)
        .filter(({ incidents }) => incidents > 0)
        .map(({ activityId, incidents }) => [activityId, incidents] as const)
      const held = new Map<string, number>()
      for (const { elementId, incidents } of screens.flatMap(
        ({ data: screen }) => (screen as ProcessScreenData).badges,
      )) {
        held.set(elementId, (held.get(elementId) ?? 0) + incidents)
      }
      const badges = [...held].filter(([, incidents]) => incidents > 0)
      expect(groups).toEqual(raised)
      expect(groups).toEqual(badges)
    },
  )
})

/**
 * The process view's incidents of a cause's element in its newest incident's process: the cause's
 * rows there, the newest naming its instance by the business key the instance screen shows.
 */
function holdActivity(
  view: ClusterDetailData,
  activity: ActivityIncidentsData,
  instance: InstanceScreenFeedData,
) {
  const [newest] = view.incidents
  const inProcess = view.incidents.filter(
    (row) => row.processDefinitionKey === newest?.processDefinitionKey,
  )
  expect([activity.totalCount, activity.next]).toEqual([inProcess.length, null])
  expect(activity).not.toHaveProperty("totalCountAtLeast")
  expect(activity.incidents.map(({ id, processInstanceId }) => [id, processInstanceId])).toEqual(
    inProcess.map((row) => [row.incidentId, row.processInstanceId]),
  )
  expect(activity.incidents.find(({ id }) => id === newest?.incidentId)?.businessKey).toBe(
    instance.instance.businessKey ?? null,
  )
}

describe("a cause of the recorded cluster: every surface's numbers over the same answers", () => {
  beforeEach(atRecordedInstant)
  afterEach(closeRecordedClusters)

  it.each([true, false])(
    "by its message signature %s: counts and lists what the overview, the incidents, engine_status, the model's incident list and the process view show",
    async (bySignature) => {
      const { engine, read } = await bootRecordedCluster()
      const { health, status } = await readOverview(read)
      const { dashboard, list } = await readIncidents(read, {})
      const now = Date.now()
      expect(health.clusters).toHaveLength(2)
      for (const cause of health.clusters) {
        const { activityId, incidentType, messageSignature } = cause
        const { view, instance, activity, opened } = await readCause(read, cause, bySignature)
        const listed = list.rows.filter(
          (row) => row.elementId === activityId && row.type === incidentType,
        )
        const group = status.incidents.find(
          (row) => row.activityId === activityId && row.type === incidentType,
        )
        const breakdown = dashboard.processes
          .flatMap(({ activities }) => activities)
          .filter((row) => row.activityId === activityId && row.incidentType === incidentType)
          .reduce((sum, row) => sum + row.scannedIncidentCount, 0)
        expect(view, cause.id).toMatchObject({
          incidentCount: cause.incidentCount,
          scannedIncidentCount: cause.scannedIncidentCount,
          processDefinitionKeys: cause.processDefinitionKeys,
          process: cause.processes?.[0] ?? null,
          messageSignature: bySignature ? messageSignature : null,
          latestIncident: listed[0]?.createdAt,
          firstSeen: listed.at(-1)?.createdAt,
          lastHourCount: listed.filter(({ createdAt }) => Date.parse(createdAt) >= now - 3_600_000)
            .length,
          totalMatching: listed.length,
        })
        expect([group?.count, breakdown, listed.length], cause.id).toEqual([
          view.incidentCount,
          view.incidentCount,
          view.incidentCount,
        ])
        expect(view.incidents.map((row) => [row.incidentId, row.processInstanceId])).toEqual(
          listed.map((row) => [row.id, row.instanceId]),
        )
        expect(group?.processInstanceIds).toEqual(listed.map(({ instanceId }) => instanceId))
        expect(view).not.toHaveProperty("incidentCountAtLeast")
        // The web app's instance screen names the same cause for the incident (its card's link).
        const [newest] = view.incidents
        expect(instance.causes).toContainEqual({
          incidentId: newest?.incidentId,
          activityId,
          incidentType,
          signature: messageSignature,
        })
        holdActivity(view, activity, instance)
        // The incident by its id alone opens at its instance, in focus, as the instance shows it.
        expect(opened.start?.view).toEqual({
          section: "instance-detail",
          processInstanceId: newest?.processInstanceId,
          incidentId: newest?.incidentId,
        })
        const shown = opened.start?.data as InstanceDetailData
        expect(shown.incidentCount).toBe(instance.incidents.length)
        expect(shown.incidents.map(({ id }) => id)).toContain(newest?.incidentId)
      }
      expect(engine.unanswered).toEqual([])
    },
  )
})
