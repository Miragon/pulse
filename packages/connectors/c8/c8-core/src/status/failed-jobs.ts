import type { BpmnProcessId, JobCount, JobFilter, TenantId } from "@miragon/pulse-engine-core"
import { FewAtOnce } from "../reading/few-at-once.js"

export type CountJobs = (filter: JobFilter) => Promise<JobCount>

export interface ProcessRef {
  readonly bpmnProcessId: BpmnProcessId
  readonly tenantId: TenantId | null
}

export interface CountedProcess {
  readonly latest: ProcessRef
  readonly withIncident: number
  readonly incidents: number
}

const NONE: JobCount = { count: 0 }

export class FailedJobs {
  static filterOf({ bpmnProcessId, tenantId }: ProcessRef): JobFilter {
    return { bpmnProcessId, tenantId, withoutRetries: true }
  }

  static mayHold({ withIncident, incidents }: CountedProcess): boolean {
    return withIncident > 0 || incidents > 0
  }

  static of<Counted extends JobCount>(
    processes: readonly CountedProcess[],
    count: (filter: JobFilter) => Promise<Counted>,
  ): Promise<(Counted | JobCount)[]> {
    return FewAtOnce.map(processes, (process) =>
      FailedJobs.mayHold(process)
        ? count(FailedJobs.filterOf(process.latest))
        : Promise.resolve(NONE),
    )
  }

  static sum(counts: readonly JobCount[]): JobCount {
    const count = counts.reduce((total, counted) => total + counted.count, 0)
    return counts.some(({ atLeast }) => atLeast === true) ? { count, atLeast: true } : { count }
  }
}
