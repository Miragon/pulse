import type { EngineScreenData } from "../format/engine-screen-data.js"
import type { FindScreenData } from "../format/find-screen-data.js"
import type { IncidentListData } from "../format/incident-list-data.js"
import type { InstanceListData } from "../format/instance-list-data.js"
import type { InstanceScreenData } from "../format/instance-screen-data.js"
import type { JobListData } from "../format/job-list-data.js"
import type { ProcessScreenData } from "../format/process-screen-data.js"
import type { TaskListData } from "../format/task-list-data.js"
import { WORLD_DISPATCH_SCREEN } from "./world-dispatch-screen.js"
import { WORLD_FIND_BY_BUSINESS_KEY, WORLD_FIND_BY_ID } from "./world-find-screens.js"
import { WORLD_INCIDENT_LIST } from "./world-incident-list.js"
import { WORLD_JOB_LIST } from "./world-job-list.js"
import { WORLD_LABEL_SCREEN } from "./world-label-screen.js"
import {
  WORLD_DISPATCH_PROCESS_SCREEN,
  WORLD_ORDER_SCREEN,
  WORLD_ORDER_V1_LIST,
  WORLD_ORDER_V1_SCREEN,
} from "./world-process-screens.js"
import { WORLD_TASK_LIST } from "./world-task-list.js"

export interface WorldScreens {
  readonly about: string
  readonly engine: EngineScreenData
  readonly instance: InstanceScreenData
  readonly calledInstance: InstanceScreenData
  readonly process: ProcessScreenData
  readonly olderVersion: ProcessScreenData
  readonly callingProcess: ProcessScreenData
  readonly instanceList: InstanceListData
  readonly find: FindScreenData
  readonly findById: FindScreenData
  readonly incidentList: IncidentListData
  readonly jobList: JobListData
  readonly taskList: TaskListData
}

export const WORLD_SCREENS: WorldScreens = {
  about:
    "The screens the builder gives over the fixed world of the conformance kit of @miragon/pulse-engine-core/testing (FakeWorld.seed() in a FakeEngine), read at asOf for an engine named conformance, in their JSON form: the engine with each process's open root incidents (none at pulse-dispatch, whose instance waits for the incident of the instance it called), the instance DSP-3001 that waits at its call activity for the incident of the instance it called, and that called instance; the process pulse-order at its latest version, which says that older versions still run, and at its version 1, where an incident stops an instance at an element; the process pulse-dispatch, whose call activity waits for an incident in the instance it called; and every instance of pulse-order's version 1, running and ended, in pages of 50 with the counts of each scope; and what the finder finds by the business key ORD-1003 (that ended instance alone) and by the id of the instance DSP-3001 called (that instance alone, which runs with its incident), the history missing nothing; and the open root incidents of the whole engine, newest first, beside the processes that hold them with their counts (pulse-order and pulse-label, never pulse-dispatch, whose call activity holds no incident of its own); and the whole engine's open jobs without retries, the fewest retries first and then by id, beside the count of every open job and of those without retries (ORD-1002's at its charge and that of the instance DSP-3001 called, at its label, the only open jobs of the world); and the whole engine's open user tasks, oldest first, beside their count (ORD-1001's on pulse-order's version 1 and ORD-2001's on its version 2, both at the review, the only open tasks of the world).",
  engine: {
    engine: "conformance",
    asOf: "2026-11-19T09:00:00.000Z",
    info: { product: "Fake engine", version: "1.0.0" },
    processes: [
      {
        bpmnProcessId: "pulse-order",
        name: "Order fulfillment",
        latestVersion: 2,
        running: 3,
        withIncident: 1,
        incidents: 1,
      },
      {
        bpmnProcessId: "pulse-dispatch",
        name: "Dispatch order",
        latestVersion: 1,
        running: 1,
        withIncident: 1,
        incidents: 0,
      },
      {
        bpmnProcessId: "pulse-label",
        name: "Print label",
        latestVersion: 1,
        running: 1,
        withIncident: 1,
        incidents: 1,
      },
    ],
    totals: { processes: 3, running: 5, withIncident: 3 },
  },
  instance: WORLD_DISPATCH_SCREEN,
  calledInstance: WORLD_LABEL_SCREEN,
  process: WORLD_ORDER_SCREEN,
  olderVersion: WORLD_ORDER_V1_SCREEN,
  callingProcess: WORLD_DISPATCH_PROCESS_SCREEN,
  instanceList: WORLD_ORDER_V1_LIST,
  find: WORLD_FIND_BY_BUSINESS_KEY,
  findById: WORLD_FIND_BY_ID,
  incidentList: WORLD_INCIDENT_LIST,
  jobList: WORLD_JOB_LIST,
  taskList: WORLD_TASK_LIST,
}
