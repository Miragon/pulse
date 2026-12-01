/**
 * The cockpit's overview and incidents on a real Camunda 8 cluster (#767, slice C2), the check
 * c8-runtime.engine.test.ts runs on its seeded world through `engine_open_cockpit`: the overview's
 * verdict and open incidents are the ones `engine_status` judges, its processes the web app's
 * engine screen's (D2), its causes the world's two incidents (pulse-order's charge, pulse-label's
 * label), each exact since the scan holds both; the incidents' cards and their sum are the model's
 * incident list's, each card's breakdown its one incident. Failed jobs and incidents by type stay
 * null, as a cluster counts neither. The suite reads, never writes, so the reads it compares are of
 * the same world, read one after the other.
 */

import type { EngineScreenData, IncidentListData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ScreenFormData } from "../../data/json-forms.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_OPEN_COCKPIT,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import type {
  CockpitAppData,
  CockpitDashboardData,
  EngineHealthData,
  IncidentsDashboardData,
} from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** The start data of `engine_open_cockpit` at `view` on the cluster. */
async function opened<Data>(read: ClusterRead, view: string): Promise<Data> {
  const app = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, { view })
  expect(app.start?.view.section).toBe(view)
  return app.start?.data as Data
}

/** The overview's verdict, counts and processes, held to engine_status and the engine screen. */
export async function overviewOfCluster(read: ClusterRead): Promise<void> {
  const { health, definitions } = await opened<{
    health: EngineHealthData
    definitions: CockpitDashboardData
  }>(read, "overview")
  const status = await read<Record<string, unknown>>(ENGINE_STATUS, {})
  const screen = await read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {})
  expect(health.status).toBe(status.status)
  expect(health.summary.totalIncidents).toBe(status.rootIncidentsTotal)
  expect(health.summary.totalIncidents).toBe(2)
  // The table's total, the landing row's, counts as the verdict does (cluster-overview.ts).
  expect(definitions.summary.totalIncidents).toBe(health.summary.totalIncidents)
  const figures = definitions.definitions.map(({ key, instances, incidentCount }) => [
    key,
    instances,
    incidentCount,
  ])
  expect(figures.sort()).toEqual(
    screen.processes
      .map(({ bpmnProcessId, running, incidents }) => [bpmnProcessId, running, incidents])
      .sort(),
  )
  expect(definitions.summary.totalFailedJobs).toBeNull()
  expect(definitions.definitions.every(({ incidents }) => incidents === null)).toBe(true)
  // The world's two incidents, a cause each, exact: the scan holds every open incident.
  expect(
    health.clusters
      .map(({ processDefinitionKeys, incidentCount }) => [processDefinitionKeys, incidentCount])
      .sort(),
  ).toEqual([
    [["pulse-label"], 1],
    [["pulse-order"], 1],
  ])
  expect(health.summary.affectedActivities).toBe(2)
}

/** The incidents' cards and sum, held to the model's incident list. */
export async function incidentsOfCluster(read: ClusterRead): Promise<void> {
  const incidents = await opened<IncidentsDashboardData>(read, "incidents")
  const list = await read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "incidents" })
  const { totals } = list.data as IncidentListData
  expect(incidents.totalCount).toBe(totals?.incidents)
  expect(incidents.processCount).toBe(totals?.processes)
  expect(
    incidents.processes
      .map(({ processDefinitionKey, incidentCount, scannedIncidentCount }) => [
        processDefinitionKey,
        incidentCount,
        scannedIncidentCount,
      ])
      .sort(),
  ).toEqual([
    ["pulse-label", 1, 1],
    ["pulse-order", 1, 1],
  ])
  expect(incidents.affectedActivityCount).toBe(2)
}
