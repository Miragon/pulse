import type { EngineScreenData } from "../format/engine-screen-data.js"
import type { FindScreenData } from "../format/find-screen-data.js"
import type { IncidentListData } from "../format/incident-list-data.js"
import type { InstanceListData } from "../format/instance-list-data.js"
import type { JobListData } from "../format/job-list-data.js"
import type { InstanceScreenData } from "../format/instance-screen-data.js"
import type { ProcessScreenData } from "../format/process-screen-data.js"
import type { TaskListData } from "../format/task-list-data.js"
import { EngineFigures, type EngineFiguresData } from "./engine-figures.js"
import { FindFigures, type FindFiguresData } from "./find-figures.js"
import { IncidentFigures, type IncidentListFiguresData } from "./incident-figures.js"
import { InstanceFigures, type InstanceFiguresData } from "./instance-figures.js"
import { JobFigures, type JobListFiguresData } from "./job-figures.js"
import {
  ProcessFigures,
  type InstanceListFiguresData,
  type ProcessFiguresData,
} from "./process-figures.js"
import { TaskFigures, type TaskListFiguresData } from "./task-figures.js"

export type { EngineFiguresData }

export class ScreenFigures {
  static engine(data: EngineScreenData): EngineFiguresData {
    return EngineFigures.of(data)
  }

  static instance(data: InstanceScreenData): InstanceFiguresData {
    return InstanceFigures.of(data)
  }

  static process(data: ProcessScreenData): ProcessFiguresData {
    return ProcessFigures.of(data)
  }

  static instanceList(data: InstanceListData): InstanceListFiguresData {
    return ProcessFigures.list(data)
  }

  static find(data: FindScreenData): FindFiguresData {
    return FindFigures.of(data)
  }

  static incidentList(data: IncidentListData): IncidentListFiguresData {
    return IncidentFigures.of(data)
  }

  static jobList(data: JobListData): JobListFiguresData {
    return JobFigures.of(data)
  }

  static taskList(data: TaskListData): TaskListFiguresData {
    return TaskFigures.of(data)
  }
}
