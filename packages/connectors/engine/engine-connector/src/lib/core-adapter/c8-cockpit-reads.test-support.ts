/**
 * The cockpit's routes on a Camunda 8 cluster beside what the model and the web app show of the
 * same numbers (#767, D2): the reads the recording script of c8-core's recorded status engine makes
 * beside the status surfaces (c8-status.record.test.ts), so the recording keeps every answer they
 * need, and the routes' numbers tests make over those answers (data/contract/*.numbers.test.ts):
 *
 * - the overview's health and processes beside `engine_status`, the web app's verdict and its
 *   engine screen, and `engine_process_stats` of each process the engine screen lists (its last
 *   24 hours, which the overview's day counts sum);
 * - the incidents of the cluster and of pulse-order beside the model's incident list of each;
 * - the instance list of pulse-order and of the whole cluster, all, with incident and searched by
 *   a business key, beside the model's list of each scope;
 * - each of the overview's causes, by its message signature and without, beside the web app's
 *   instance screen of its newest incident's instance, the incidents of its element in that
 *   incident's process (the process view's activity incidents) and the cockpit opened at that
 *   incident by its id alone;
 * - each process's jobs without retries on the overview, `engine_status`, the process view, the
 *   jobs view and `engine_process_stats` (#841 J5), its counts per element with their jobs without
 *   retries (J6) and the process screen of each of its versions
 *   (c8-failed-jobs-reads.test-support.ts);
 * - the jobs of the cluster and of pulse-order, every open job and those without retries, beside
 *   the model's jobs screen of each (job-lists.test-support.ts, #841 M6), and the model's jobs of
 *   pulse-order and pulse-label at each element and of each instance beside their counts per
 *   element (job-scopes.test-support.ts, #941);
 * - each process's open user tasks per element on `engine_activity_counts` and the process view,
 *   and each of its running instances on the web app's instance screen, whose user task waits they
 *   count (#841 U3, c8-open-tasks-reads.test-support.ts);
 * - the model's incident list of the cluster narrowed by each of its filters
 *   (incident-filters.test-support.ts, #841 M5);
 * - the model's open user tasks of the cluster, of pulse-order, at its review and of its latest
 *   version there, beside that version's process screen, and of each listed instance beside its
 *   instance screen (task-lists.test-support.ts, #841 U6).
 *
 * Each reads through the module's own tools and feeds as a client calls them (`ClusterRead`).
 */

import type {
  EngineInstanceListData,
  EngineScreenData,
  IncidentListData,
} from "@miragon/pulse-screens"
import type { ScreenFormData } from "../../data/json-forms.js"
import type { ProcessStatsData } from "../../data/process-stats-data.js"
import type { InstanceScreenFeedData } from "../../data/screens/instance-screen-data.js"
import {
  ENGINE_ACTIVITY_INCIDENTS_DATA,
  ENGINE_CLUSTER_DETAIL_DATA,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INSTANCES_DATA,
  ENGINE_PROCESS_STATS,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import type {
  ActivityIncidentsData,
  ClusterDetailData,
  CockpitAppData,
  CockpitDashboardData,
  EngineHealthCluster,
  EngineHealthData,
  IncidentsDashboardData,
  ProcessInstancesData,
} from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"
import { readFailedJobs } from "./c8-failed-jobs-reads.test-support.js"
import { readIncidentFilters, screenCallOf } from "./incident-filters.test-support.js"
import { CLUSTER_JOB_LISTS, readEachJobList } from "./job-lists.test-support.js"
import { CLUSTER_JOB_SCOPES, readJobScopes } from "./job-scopes.test-support.js"
import { readOpenTasks } from "./c8-open-tasks-reads.test-support.js"
import { CLUSTER_TASK_LISTS, readTaskLists } from "./task-lists.test-support.js"

/** A process of a cluster's `engine_status`: a key in one tenant, its counts. */
interface StatusDefinition {
  readonly key: string
  readonly tenantId?: string
  readonly instances: number
  readonly failedJobs: number | null
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

/** An incident group of a cluster's `engine_status`: where, which type, how many, since when. */
interface StatusGroup {
  readonly processDefinitionKey: string
  readonly activityId: string
  readonly type: string
  readonly count: number
  readonly firstAt: string
  readonly lastAt: string
  readonly processInstanceIds: readonly string[]
}

/** What a cluster's `engine_status` says of the numbers the overview shows. */
interface ClusterStatusData {
  readonly status: string | null
  readonly rootIncidentsTotal: number | null
  readonly rootIncidentsAtLeast?: true
  readonly definitions: readonly StatusDefinition[]
  readonly incidents: readonly StatusGroup[]
  /** The lists it cut, a scan of incidents among them; none where each is whole. */
  readonly truncated?: readonly string[]
}

/** The overview's health and processes, beside the model's status and the web app's screens. */
export interface OverviewReads {
  readonly health: EngineHealthData
  readonly definitions: CockpitDashboardData
  readonly status: ClusterStatusData
  readonly verdict: { readonly status: string | null }
  readonly screen: EngineScreenData
  /** The numbers of each process `screen` lists, in its order, by day in UTC. */
  readonly stats: readonly ProcessStatsData[]
}

/** The overview of the cluster as the chat, the model and the web app show it. */
export async function readOverview(read: ClusterRead): Promise<OverviewReads> {
  const [health, definitions, status, verdict, screen] = await Promise.all([
    read<EngineHealthData>(ENGINE_HEALTH_DATA, {}),
    read<CockpitDashboardData>(ENGINE_COCKPIT_OVERVIEW_DATA, {}),
    read<ClusterStatusData>(ENGINE_STATUS, {}),
    read<{ readonly status: string | null }>(ENGINE_SCREEN_VERDICT_DATA, {}),
    read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {}),
  ])
  const stats = await Promise.all(
    screen.processes.map(({ bpmnProcessId }) =>
      read<ProcessStatsData>(ENGINE_PROCESS_STATS, {
        processDefinitionKey: bpmnProcessId,
        bucket: "day",
      }),
    ),
  )
  return { health, definitions, status, verdict, screen, stats }
}

/** The incidents the numbers tests read: the whole cluster's, then pulse-order's. */
const INCIDENT_SCOPES: readonly { readonly processDefinitionKey?: string }[] = [
  {},
  { processDefinitionKey: "pulse-order" },
]

/** The chat's incidents of `scope` and the model's incident list of the same scope. */
export async function readIncidents(
  read: ClusterRead,
  scope: { readonly processDefinitionKey?: string },
): Promise<{ readonly dashboard: IncidentsDashboardData; readonly list: IncidentListData }> {
  const [dashboard, list] = await Promise.all([
    read<IncidentsDashboardData>(ENGINE_INCIDENTS_DATA, scope),
    read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "incidents", ...scope }),
  ])
  return { dashboard, list: list.data as IncidentListData }
}

/**
 * An instance list the cockpit opens: a process's or the whole cluster's, all or with incident,
 * searched by a whole business key or not.
 */
export interface ListAsked {
  readonly processDefinitionKey?: string
  readonly withIncidents?: true
  readonly search?: string
}

/** The instance lists the numbers tests read: ORD-1002 runs pulse-order with its incident. */
export const INSTANCE_LISTS: readonly ListAsked[] = [
  { processDefinitionKey: "pulse-order" },
  { processDefinitionKey: "pulse-order", withIncidents: true },
  { processDefinitionKey: "pulse-order", search: "ORD-1002" },
  {},
  { withIncidents: true },
  { search: "ORD-1002" },
]

/** The chat's instance list `asked` for and the model's list of the same instances. */
export async function readInstances(
  read: ClusterRead,
  asked: ListAsked,
): Promise<{ readonly list: ProcessInstancesData; readonly screen: EngineInstanceListData }> {
  const { withIncidents, search, ...process } = asked
  const scope = withIncidents === true ? "withIncident" : "running"
  const [list, screen] = await Promise.all([
    read<ProcessInstancesData>(ENGINE_PROCESS_INSTANCES_DATA, { ...asked }),
    read<ScreenFormData>(ENGINE_GET_SCREEN, {
      screen: "instances",
      scope,
      ...process,
      ...(search === undefined ? {} : { businessKey: search }),
    }),
  ])
  return { list, screen: screen.data as EngineInstanceListData }
}

/** What the chat and the web app show of a cause and of its newest incident. */
interface CauseReads {
  readonly view: ClusterDetailData
  /** The web app's instance screen of the incident's instance, which names the incident's cause. */
  readonly instance: InstanceScreenFeedData
  /** The incidents of the cause's element in the incident's process, as the process view pages them. */
  readonly activity: ActivityIncidentsData
  /** The cockpit opened at the incident by its id alone. */
  readonly opened: CockpitAppData
}

/**
 * The chat's cause view of `cause`, by its message signature where `bySignature`, and of its newest
 * incident the web app's instance screen of its instance, the incidents of its element in its
 * process and the cockpit opened at it by its id.
 */
export async function readCause(
  read: ClusterRead,
  cause: EngineHealthCluster,
  bySignature: boolean,
): Promise<CauseReads> {
  const view = await read<ClusterDetailData>(ENGINE_CLUSTER_DETAIL_DATA, {
    activityId: cause.activityId,
    incidentType: cause.incidentType,
    ...(bySignature ? { messageSignature: cause.messageSignature } : {}),
  })
  const [newest] = view.incidents
  const [instance, activity, opened] = await Promise.all([
    read<InstanceScreenFeedData>(ENGINE_SCREEN_INSTANCE_DATA, {
      instance: newest?.processInstanceId,
    }),
    read<ActivityIncidentsData>(ENGINE_ACTIVITY_INCIDENTS_DATA, {
      processDefinitionKey: newest?.processDefinitionKey,
      activityId: cause.activityId,
    }),
    read<CockpitAppData>(ENGINE_OPEN_COCKPIT, {
      view: "incident-detail",
      incidentId: newest?.incidentId,
    }),
  ])
  return { view, instance, activity, opened }
}

/**
 * Every read above, as the recording makes them: the overview, the incidents of each scope, each
 * instance list, each of the overview's causes both ways, then the jobs without retries, then each
 * job list, then the open user tasks per element, then the incident list by each filter, then the
 * task lists.
 */
export async function readCockpitRoutes(read: ClusterRead): Promise<void> {
  const { health } = await readOverview(read)
  for (const scope of INCIDENT_SCOPES) await readIncidents(read, scope)
  for (const asked of INSTANCE_LISTS) await readInstances(read, asked)
  for (const cause of health.clusters) {
    for (const bySignature of [true, false]) await readCause(read, cause, bySignature)
  }
  await readFailedJobs(read)
  await readEachJobList(read, CLUSTER_JOB_LISTS)
  await readJobScopes(read, CLUSTER_JOB_SCOPES)
  await readOpenTasks(read)
  await readIncidentFilters(screenCallOf(read))
  await readTaskLists(read, CLUSTER_TASK_LISTS)
}
