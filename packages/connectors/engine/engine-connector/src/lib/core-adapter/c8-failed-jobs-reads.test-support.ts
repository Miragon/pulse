/**
 * A Camunda 8 cluster's jobs without retries on every surface that counts them (#841, slices J5
 * and J6): the reads the recording script of c8-core's recorded status engine makes beside the
 * status surfaces (c8-status.record.test.ts, through `readCockpitRoutes`), so the recording keeps
 * every answer they need, and the numbers tests make over those answers
 * (data/contract/cluster-failed-jobs.numbers.test.ts, cluster-element-failed-jobs.numbers.test.ts):
 * the overview's processes and `engine_status`, then for each process the engine screen lists the
 * cockpit's process view, the jobs view of its jobs without retries, `engine_process_stats` of its
 * last 14 days, `engine_activity_counts` of its key, whose elements count them apart, and the web
 * app's process screen of each of its versions, whose badges those counts sum
 * (tools/activity-counts.numbers.test.ts, data/contract/cluster-process.numbers.test.ts), each
 * through the module's own tools and feeds as a client calls them (`ClusterRead`).
 */

import type { EngineScreenData, ProcessScreenData } from "@miragon/pulse-screens"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ProcessStatsData } from "../../data/process-stats-data.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_JOBS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_PROCESS_STATS,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import type { CockpitDashboardData, JobPanelData, ProcessIncidentsData } from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** A process's row of a cluster's `engine_status`: its key in its tenant, its jobs without retries. */
interface StatusRow {
  readonly key: string
  readonly tenantId?: string
  readonly failedJobs: number | null
  readonly failedJobsAtLeast?: true
}

/** One process as each surface counts its jobs without retries. */
interface ProcessFailedJobs {
  readonly key: string
  readonly process: ProcessIncidentsData
  readonly jobs: JobPanelData
  readonly stats: ProcessStatsData
  /** `engine_activity_counts` of its key: its elements' jobs without retries among their counts. */
  readonly counts: ActivityCountsData
  /** The web app's process screen of each of its versions. */
  readonly screens: readonly ProcessScreenData[]
}

/** The jobs without retries of the cluster as the chat, the model and the web app show them. */
export interface FailedJobsReads {
  readonly overview: CockpitDashboardData
  readonly status: { readonly definitions: readonly StatusRow[]; readonly unread: string[] }
  readonly processes: readonly ProcessFailedJobs[]
}

/**
 * One process of the engine screen as the process view, the jobs view, its numbers and its counts
 * per element count it, and the process screen of each of its versions.
 */
async function readProcess(read: ClusterRead, key: string): Promise<ProcessFailedJobs> {
  const [process, jobs, stats, counts, latest] = await Promise.all([
    read<ProcessIncidentsData>(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: key }),
    read<JobPanelData>(ENGINE_JOBS_DATA, { processDefinitionKey: key, failedOnly: true }),
    read<ProcessStatsData>(ENGINE_PROCESS_STATS, { processDefinitionKey: key, bucket: "day" }),
    read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: key }),
    read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process: key }),
  ])
  const screens = await Promise.all(
    latest.versions.map(({ definition }) =>
      read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, {
        process: key,
        version: definition.version,
      }),
    ),
  )
  return { key, process, jobs, stats, counts, screens }
}

/** The overview and `engine_status` at once, then each process the engine screen lists. */
export async function readFailedJobs(read: ClusterRead): Promise<FailedJobsReads> {
  const [overview, status, screen] = await Promise.all([
    read<CockpitDashboardData>(ENGINE_COCKPIT_OVERVIEW_DATA, {}),
    read<FailedJobsReads["status"]>(ENGINE_STATUS, {}),
    read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {}),
  ])
  const processes = await Promise.all(
    screen.processes.map(({ bpmnProcessId }) => readProcess(read, bpmnProcessId)),
  )
  return { overview, status, processes }
}
