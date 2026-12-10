/**
 * The cockpit's causes on a real Camunda 8 cluster (#767, slice C7), the check
 * c8-runtime.engine.test.ts runs on its seeded world after the incidents: each of the overview's
 * causes (the world's two incidents, pulse-order's charge and pulse-label's label) opens its cause
 * view through `engine_open_cockpit` with the overview's count (D2), its one incident listed in its
 * process, by its message signature and without it alike; the web app's instance screen of that
 * incident's instance names the same cause for it, the incidents of its activity in its process
 * are that incident, and `engine_open_cockpit` opens that incident by its id alone at its instance,
 * the incident in focus. The suite reads, never writes, so the reads compare one world.
 */

import { expect } from "vitest"
import type { InstanceScreenFeedData } from "../../data/screens/instance-screen-data.js"
import {
  ENGINE_ACTIVITY_INCIDENTS_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_SCREEN_INSTANCE_DATA,
} from "../../tool-names.js"
import type {
  ActivityIncidentsData,
  ClusterDetailData,
  CockpitAppData,
  EngineHealthCluster,
  EngineHealthData,
} from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** The cause view of `cause` on the cluster, by its message signature where `bySignature`. */
async function causeView(
  read: ClusterRead,
  cause: EngineHealthCluster,
  bySignature: boolean,
): Promise<ClusterDetailData> {
  const app = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, {
    view: "cluster-detail",
    activityId: cause.activityId,
    incidentType: cause.incidentType,
    ...(bySignature ? { messageSignature: cause.messageSignature } : {}),
  })
  expect(app.start?.view.section).toBe("cluster-detail")
  return app.start?.data as ClusterDetailData
}

/** Each of the overview's causes as its cause view, the instance screen and its activity show it. */
export async function causesOfCluster(read: ClusterRead): Promise<void> {
  const overview = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, { view: "overview" })
  const { health } = overview.start?.data as { health: EngineHealthData }
  expect(health.clusters).toHaveLength(2)
  for (const cause of health.clusters) {
    for (const bySignature of [true, false]) {
      const view = await causeView(read, cause, bySignature)
      expect(view, cause.id).toMatchObject({
        incidentCount: cause.incidentCount,
        scannedIncidentCount: 1,
        processDefinitionKeys: cause.processDefinitionKeys,
        process: cause.processes?.[0],
        totalMatching: 1,
      })
      expect(view).not.toHaveProperty("incidentCountAtLeast")
    }
    const [row] = (await causeView(read, cause, true)).incidents
    expect(row?.incidentId).toBe(cause.representativeIncidentId)
    const screen = await read<InstanceScreenFeedData>(ENGINE_SCREEN_INSTANCE_DATA, {
      instance: row?.processInstanceId,
    })
    expect(screen.causes).toContainEqual({
      incidentId: row?.incidentId,
      activityId: cause.activityId,
      incidentType: cause.incidentType,
      signature: cause.messageSignature,
    })
    const rows = await read<ActivityIncidentsData>(ENGINE_ACTIVITY_INCIDENTS_DATA, {
      processDefinitionKey: row?.processDefinitionKey,
      activityId: cause.activityId,
    })
    expect(rows).toMatchObject({ totalCount: 1, next: null })
    // A cluster's own incident offers the retry where its job ran out of retries (#842 S6, W2):
    // one of the four `*_NO_RETRIES` types, its job named.
    expect(
      rows.incidents.map(({ id, incidentType, recovery }) => [id, incidentType, recovery]),
    ).toEqual([
      [
        row?.incidentId,
        cause.incidentType,
        /_NO_RETRIES$/.test(cause.incidentType) ? { action: "retry-incident" } : null,
      ],
    ])
    const opened = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, {
      view: "incident-detail",
      incidentId: row?.incidentId,
    })
    expect(opened.start?.view).toEqual({
      section: "instance-detail",
      processInstanceId: row?.processInstanceId,
      incidentId: row?.incidentId,
    })
  }
}
