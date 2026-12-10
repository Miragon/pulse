import type { EngineInfo } from "@miragon/pulse-engine-core"
import type { CauseListData } from "../format/cause-list-data.js"
import type { EngineInfoData, EngineScreenData } from "../format/engine-screen-data.js"
import type { FindScreenData } from "../format/find-screen-data.js"
import type { IncidentListData } from "../format/incident-list-data.js"
import type { JobListData } from "../format/job-list-data.js"
import type {
  EngineInstanceListData,
  InstanceListData,
  ProcessInstanceListData,
} from "../format/instance-list-data.js"
import type { CallLinkData, InstanceScreenData } from "../format/instance-screen-data.js"
import type { ProcessScreenData } from "../format/process-screen-data.js"
import type { TaskListData } from "../format/task-list-data.js"
import { CauseListJson } from "./cause-list-json.js"
import type { CauseListModel } from "./cause-list-model.js"
import type { EngineScreenModel } from "./engine-screen-model.js"
import { FindJson } from "./find-json.js"
import type { FindModel } from "./finder-model.js"
import { IncidentListJson } from "./incident-list-json.js"
import type { IncidentListModel } from "./incident-list-model.js"
import { InstanceJson } from "./instance-json.js"
import { JobListJson } from "./job-list-json.js"
import type { JobListModel } from "./job-list-model.js"
import type {
  EngineInstanceListModel,
  InstanceListModel,
  ProcessInstanceListModel,
} from "./instance-list-model.js"
import type { CallLinkModel, InstanceScreenModel } from "./instance-screen-model.js"
import { ProcessJson } from "./process-json.js"
import { ProcessRowJson } from "./process-row-json.js"
import type { ProcessScreenModel } from "./process-screen-model.js"
import { TaskListJson } from "./task-list-json.js"
import type { TaskListModel } from "./task-list-model.js"

export class ScreenJson {
  static engine(model: EngineScreenModel): EngineScreenData {
    const { processes, running, withIncident } = model.totals
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      info: model.info === undefined ? null : ScreenJson.info(model.info),
      processes: model.processes.map((summary) => ProcessRowJson.of(summary)),
      totals: { processes, running, withIncident },
    }
  }

  static instance(model: InstanceScreenModel): InstanceScreenData {
    return InstanceJson.of(model)
  }

  static process(model: ProcessScreenModel): ProcessScreenData {
    return ProcessJson.of(model)
  }

  static instanceList(model: InstanceListModel): InstanceListData {
    return ProcessJson.list(model)
  }

  static engineInstanceList(model: EngineInstanceListModel): EngineInstanceListData {
    return ProcessJson.engineList(model)
  }

  static processInstanceList(model: ProcessInstanceListModel): ProcessInstanceListData {
    return ProcessJson.processList(model)
  }

  static find(model: FindModel): FindScreenData {
    return FindJson.of(model)
  }

  static incidentList(model: IncidentListModel): IncidentListData {
    return IncidentListJson.of(model)
  }

  static causeList(model: CauseListModel): CauseListData {
    return CauseListJson.of(model)
  }

  static jobList(model: JobListModel): JobListData {
    return JobListJson.of(model)
  }

  static taskList(model: TaskListModel): TaskListData {
    return TaskListJson.of(model)
  }

  static callLinks(links: readonly CallLinkModel[]): CallLinkData[] {
    return InstanceJson.calls(links)
  }

  private static info({ product, version }: EngineInfo): EngineInfoData {
    return { product, version }
  }
}
