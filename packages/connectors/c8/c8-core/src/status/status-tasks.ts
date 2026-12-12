import {
  BpmnProcessId,
  type DefinitionSummary,
  type TaskCount,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import type { ScannedIncident } from "../model/scanned-incidents.js"
import { FewAtOnce } from "../reading/few-at-once.js"

export type CountTasks = (filter: TaskFilter) => Promise<TaskCount>

export interface NamedProcess {
  readonly key: string
  readonly rows: readonly DefinitionSummary[]
  readonly incidents: boolean
}

export type CountProcessTasks = (process: NamedProcess) => Promise<TaskCount | null>

export interface ClusterTasks {
  readonly open: number
  readonly openAtLeast?: true
}

export interface StatusTasksRead {
  readonly tasks: ClusterTasks | null
  readonly unread: boolean
}

export interface StatusTasksAsk {
  readonly keys: readonly string[]
  readonly rows: readonly DefinitionSummary[]
  readonly incidents: readonly ScannedIncident[]
  readonly count: CountTasks
  readonly countProcess: CountProcessTasks | undefined
}

const FAILED: StatusTasksRead = { tasks: null, unread: false }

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

  static namedOf(
    keys: readonly string[],
    rows: readonly DefinitionSummary[],
    incidents: readonly ScannedIncident[],
  ): NamedProcess[] {
    const scanned = new Set<string>(incidents.map(({ definition }) => definition.bpmnProcessId))
    return keys.map((key) => ({
      key,
      rows: rows.filter(({ latest }) => latest.bpmnProcessId === key),
      incidents: scanned.has(key),
    }))
  }

  static async ofProcesses(
    named: readonly NamedProcess[],
    count: CountProcessTasks,
  ): Promise<ClusterTasks | null> {
    const counts = await FewAtOnce.map(named, count)
    return counts.every((counted): counted is TaskCount => counted !== null)
      ? StatusTasks.sum(counts)
      : null
  }

  static async read(ask: StatusTasksAsk): Promise<StatusTasksRead> {
    const { keys, rows, incidents, count, countProcess } = ask
    try {
      if (keys.length > 0 && countProcess !== undefined) {
        const named = StatusTasks.namedOf(keys, rows, incidents)
        const tasks = await StatusTasks.ofProcesses(named, countProcess)
        return { tasks, unread: tasks === null }
      }
      return { tasks: await StatusTasks.of(keys, count), unread: false }
    } catch {
      return FAILED
    }
  }

  static sum(counts: readonly TaskCount[]): ClusterTasks {
    const open = counts.reduce((total, counted) => total + counted.count, 0)
    return counts.some(({ atLeast }) => atLeast === true) ? { open, openAtLeast: true } : { open }
  }
}
