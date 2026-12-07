import { BpmnProcessId, type TaskCount, type TaskFilter } from "@miragon/pulse-engine-core"
import { FewAtOnce } from "../reading/few-at-once.js"

export type CountTasks = (filter: TaskFilter) => Promise<TaskCount>

export interface ClusterTasks {
  readonly open: number
  readonly openAtLeast?: true
}

export class StatusTasks {
  static filtersOf(keys: readonly string[]): TaskFilter[] {
    if (keys.length === 0) {
      return [{}]
    }
    return keys.map((key) => ({ bpmnProcessId: BpmnProcessId(key) }))
  }

  static async of(keys: readonly string[], count: CountTasks): Promise<ClusterTasks> {
    return StatusTasks.sum(await FewAtOnce.map(StatusTasks.filtersOf(keys), count))
  }

  static sum(counts: readonly TaskCount[]): ClusterTasks {
    const open = counts.reduce((total, counted) => total + counted.count, 0)
    return counts.some(({ atLeast }) => atLeast === true) ? { open, openAtLeast: true } : { open }
  }
}
