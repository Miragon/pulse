/**
 * A Camunda 8 cluster's open user tasks per element on every surface that counts them (#841, slice
 * U3): the reads the recording script of c8-core's recorded status engine makes beside the status
 * surfaces (c8-status.record.test.ts, through `readCockpitRoutes`), so the recording keeps every
 * answer they need, and the numbers test makes over those answers
 * (data/contract/cluster-element-open-tasks.numbers.test.ts): for each process the engine screen
 * lists, `engine_activity_counts` of its key and the cockpit's process view, whose counts per
 * element hold its open user tasks, and each of its instances that runs (the model's instance
 * list, `engine_get_screen` of kind `instances`) as the web app's instance screen shows it, whose
 * user task waits they count, each through the module's own tools and feeds as a client calls them
 * (`ClusterRead`).
 */

import type { EngineInstanceListData, EngineScreenData } from "@miragon/pulse-screens"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ScreenFormData } from "../../data/json-forms.js"
import type { InstanceScreenFeedData } from "../../data/screens/instance-screen-data.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_GET_SCREEN,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
} from "../../tool-names.js"
import type { ProcessIncidentsData } from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** One process as the tool and the process view count its open user tasks, and its instances. */
export interface ProcessOpenTasks {
  readonly key: string
  /** `engine_activity_counts` of its key: its elements' open user tasks among their counts. */
  readonly counts: ActivityCountsData
  readonly process: ProcessIncidentsData
  /** The model's list of its instances that run, one page. */
  readonly running: EngineInstanceListData
  /** The web app's instance screen of each instance `running` lists, in its order. */
  readonly instances: readonly InstanceScreenFeedData[]
}

/** One process: its counts, its process view, its running instances and each one's screen. */
async function readProcess(read: ClusterRead, key: string): Promise<ProcessOpenTasks> {
  const [counts, process, list] = await Promise.all([
    read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: key }),
    read<ProcessIncidentsData>(ENGINE_PROCESS_INCIDENTS_DATA, { processDefinitionKey: key }),
    read<ScreenFormData>(ENGINE_GET_SCREEN, {
      screen: "instances",
      scope: "running",
      processDefinitionKey: key,
    }),
  ])
  const running = list.data as EngineInstanceListData
  const instances = await Promise.all(
    running.rows.map(({ id }) =>
      read<InstanceScreenFeedData>(ENGINE_SCREEN_INSTANCE_DATA, { instance: id }),
    ),
  )
  return { key, counts, process, running, instances }
}

/** Each process the engine screen lists, as the tool, the process view and its instances show it. */
export async function readOpenTasks(read: ClusterRead): Promise<ProcessOpenTasks[]> {
  const screen = await read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {})
  return Promise.all(screen.processes.map(({ bpmnProcessId }) => readProcess(read, bpmnProcessId)))
}
