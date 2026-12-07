import { IsoTimestamp } from "@miragon/pulse-engine-core"
import type { JobView, SearchFilter } from "../rest/index.js"
import { JobFilters } from "./job-filters.js"

const TYPE = "io.camunda.zeebe:userTask"
const KIND = "BPMN_ELEMENT"
const ZONE_REGION = /\[[^\]]*\]$/

export class JobWorkerTasks {
  static filterOf(tasks: SearchFilter): SearchFilter {
    return { ...JobFilters.openOf(tasks), type: TYPE, kind: KIND }
  }

  static holds(job: Pick<JobView, "type" | "kind">): boolean {
    return job.type === TYPE && job.kind === KIND
  }

  static dueAtOf(dueDate: string | undefined): IsoTimestamp | undefined {
    const at = dueDate === undefined ? Number.NaN : Date.parse(dueDate.replace(ZONE_REGION, ""))
    return Number.isNaN(at) ? undefined : IsoTimestamp(new Date(at).toISOString())
  }
}
