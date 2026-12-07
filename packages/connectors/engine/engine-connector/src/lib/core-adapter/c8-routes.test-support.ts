/**
 * The cockpit's overview, incidents and process on a real Camunda 8 cluster (#767, slices C2 and
 * C4), the check c8-runtime.engine.test.ts runs on its seeded world through `engine_open_cockpit`:
 * the overview's verdict and open incidents are the ones `engine_status` judges, its processes the
 * web app's engine screen's (D2), its causes the world's two incidents (pulse-order's charge,
 * pulse-label's label), each exact since the scan holds both; the incidents' cards and their sum
 * are the model's incident list's, each card's breakdown its one incident. Its jobs without retries
 * are `engine_status`'s per process (#841 J5); incidents by type stay null, as a cluster counts
 * none by type. The instance list of pulse-order (#767,
 * slice C3) is the model's list of the process (one builder on one floor, D2): its running
 * instances of both versions, each naming its process and version, its suspension null; the whole
 * cluster's lists every process. An instance and its history (#767, slice C5) are the web app's
 * instance screen's of the same instance: DSP-3001's root incident in the instance it called at its
 * call activity, its path counted whole. The suite reads, never writes, so the reads it compares are
 * of the same world, read one after the other.
 */

import type { SeededWorld } from "@miragon/pulse-engine-core/testing"
import type {
  EngineScreenData,
  IncidentListData,
  InstanceScreenData,
  ProcessInstanceListData,
  ProcessScreenData,
} from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ScreenFormData } from "../../data/json-forms.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_GET_SCREEN,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import type {
  CockpitAppData,
  CockpitDashboardData,
  EngineHealthData,
  HistoryTimelineData,
  IncidentsDashboardData,
  InstanceDetailData,
  ProcessElementRow,
  ProcessIncidentsData,
  ProcessInstancesData,
} from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** The start data of `engine_open_cockpit` at `view` on the cluster, with `ids`. */
async function opened<Data>(
  read: ClusterRead,
  view: string,
  ids: Record<string, unknown> = {},
): Promise<Data> {
  const app = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, { view, ...ids })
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
  // The world's jobs without retries (#841 J5): ORD-1002's charge and the label DSP-3001 called,
  // each in its process's row as engine_status counts it.
  expect(definitions.summary.totalFailedJobs).toBe(2)
  const rows = status.definitions as readonly { key: string; failedJobs: number | null }[]
  expect(definitions.definitions.map(({ key, failedJobs }) => [key, failedJobs]).sort()).toEqual(
    rows.map(({ key, failedJobs }) => [key, failedJobs]).sort(),
  )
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

/**
 * The process of pulse-order and of pulse-dispatch (#767, slice C4), held to the web app's process
 * screen (its versions' running instances, its latest version), to `engine_activity_counts` (its
 * counts per element, and its incidents per activity those raised at each element, C7) and to the
 * engine screen (its open incidents, exact, since the scan holds the world's charge), and its jobs
 * without retries counted (#841 J5); null what a cluster does not hold. pulse-dispatch holds no
 * incident of its own, so it names the processes that do.
 */
export async function processOfCluster(read: ClusterRead): Promise<void> {
  const figures = (rows: ReadonlyArray<Omit<ProcessElementRow, "activityName" | "inDiagram">>) =>
    rows.map(({ activityId, running, incidents, incidentsInCalledInstances }) => [
      activityId,
      running,
      incidents,
      incidentsInCalledInstances,
    ])
  const engine = await read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {})
  for (const process of ["pulse-order", "pulse-dispatch"]) {
    const app = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, {
      view: "process-detail",
      processDefinitionKey: process,
    })
    expect(app.start?.view.section).toBe("process-detail")
    const data = app.start?.data as ProcessIncidentsData
    const screen = await read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process })
    const counts = await read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, {
      processDefinitionKey: process,
    })
    const row = engine.processes.find(({ bpmnProcessId }) => bpmnProcessId === process)
    expect(data, process).toMatchObject({
      diagramDefinitionId: screen.selected?.id,
      diagramVersion: screen.selected?.version,
      runningInstances: screen.versions.reduce((sum, { running }) => sum + running, 0),
      incidentCount: row?.incidents,
      // ORD-1002's charge ran out of retries; pulse-dispatch's call waits on the label's.
      failedJobs: process === "pulse-order" ? 1 : 0,
    })
    expect(data).not.toHaveProperty("incidentCountAtLeast")
    expect(figures(data.elements?.activities ?? []), process).toEqual(figures(counts.activities))
    const raised = counts.activities.filter(({ incidents }) => incidents > 0)
    expect(
      data.activities?.map(({ activityId, incidentCount }) => [activityId, incidentCount]),
    ).toEqual(raised.map(({ activityId, incidents }) => [activityId, incidents]))
  }
  const dispatch = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, {
    view: "process-detail",
    processDefinitionKey: "pulse-dispatch",
  })
  const { siblingsWithIncidents } = dispatch.start?.data as ProcessIncidentsData
  expect(
    siblingsWithIncidents?.map(({ processDefinitionKey }) => processDefinitionKey).sort(),
  ).toEqual(["pulse-label", "pulse-order"])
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

/**
 * The instance `instanceId` (DSP-3001) and its history, held to the web app's instance screen of
 * it: its root incident in the instance it called, shaped as Camunda 7's copy at the call activity
 * that called it, its waits, its path counted whole.
 */
export async function instanceOfCluster(read: ClusterRead, instanceId: string): Promise<void> {
  const ids = { processInstanceId: instanceId }
  const instance = await opened<InstanceDetailData>(read, "instance-detail", ids)
  const screen = await read<InstanceScreenData>(ENGINE_SCREEN_INSTANCE_DATA, {
    instance: instanceId,
  })
  expect(instance.incidentCount).toBe(screen.incidents.length)
  const [card] = screen.incidents
  expect(instance.incidents).toEqual([
    expect.objectContaining({
      id: card?.rootIncident.id,
      activityId: screen.calls[0]?.elementId,
      recovery: null,
      rootCause: expect.objectContaining({
        activityId: card?.elementId,
        processInstanceId: card?.liesIn?.instanceId,
      }) as unknown,
    }),
  ])
  expect(instance.waits).toHaveLength(screen.waits.length)
  expect(instance.activityTree).toBeNull()
  const history = await opened<HistoryTimelineData>(read, "history", ids)
  expect(history).toMatchObject({ totalActivities: screen.path.length, newestSteps: true })
}

/** The instance list of pulse-order and of the whole cluster, held to the model's process list. */
export async function instancesOfCluster(read: ClusterRead, world: SeededWorld): Promise<void> {
  const process = { processDefinitionKey: "pulse-order" }
  const list = await opened<ProcessInstancesData>(read, "process-instances", process)
  const screen = await read<ScreenFormData>(ENGINE_GET_SCREEN, {
    screen: "instances",
    scope: "running",
    ...process,
  })
  const { rows, counts } = screen.data as ProcessInstanceListData
  expect(list.instances.map(({ id }) => id)).toEqual(rows.map(({ id }) => id))
  expect([list.totalCount, list.allCount, list.withIncidentCount]).toEqual([
    counts?.running,
    counts?.running,
    counts?.withIncident,
  ])
  expect(list.suspendedCount).toBeNull()
  expect(list.atLeast).toBeUndefined()
  const ids = list.instances.map(({ id }) => id)
  for (const alias of ["ORD-1001", "ORD-1002", "ORD-2001"] as const) {
    expect(ids).toContain(world.instanceIds[alias])
  }
  const keys = new Set(list.instances.map(({ processDefinitionKey }) => processDefinitionKey))
  expect(keys).toEqual(new Set(["pulse-order"]))
  expect(new Set(list.instances.map(({ version }) => version))).toEqual(new Set([1, 2]))
  const whole = await read<ProcessInstancesData>(ENGINE_PROCESS_INSTANCES_DATA, {})
  expect(whole.processDefinitionKey).toBeNull()
  if (whole.next === null) {
    expect(whole.instances.map(({ id }) => id)).toContain(world.instanceIds["DSP-3001"])
  }
}
