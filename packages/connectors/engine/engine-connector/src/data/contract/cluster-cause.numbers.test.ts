/**
 * The same numbers on every surface (D2): a cause of a Camunda 8 cluster (#767, slice C7) counts
 * what the overview's cause, the incidents' breakdown of its card and the model's incident list
 * (`engine_get_screen` `incidents`, the web app's incident screen) show of it over the same reads,
 * and the web app's instance screen names the same cause for each of its incidents; a process's
 * incidents per activity count what `engine_activity_counts` and the model's process screen
 * (`engine_get_screen` `process`, the web app's process screen) draw raised at each element. Over
 * the engine contract's runtime of a cluster, the kit's fake world: its two incidents, pulse-order's
 * charge and pulse-label's label, which pulse-dispatch's call activity waits for.
 */

import { describe, expect, it } from "vitest"
import type { IncidentListData, ProcessScreenData } from "@miragon/pulse-screens"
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
  ClusterDetailData,
  EngineHealthData,
  IncidentsDashboardData,
  ProcessIncidentsData,
} from "../../view-models.js"
import type { InstanceScreenFeedData } from "../screens/instance-screen-data.js"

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
