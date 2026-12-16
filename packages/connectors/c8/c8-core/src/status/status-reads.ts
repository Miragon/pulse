import { BpmnProcessId, type IncidentFilter, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { C8Runtime } from "../c8-runtime.js"
import type { ClusterStatusReads } from "./cluster-status.js"
import { IncidentScans } from "./incident-scans.js"
import { ProcessTasks } from "./process-tasks.js"

export class StatusReads {
  static over(runtime: ProcessRuntime): ClusterStatusReads {
    const reads: ClusterStatusReads = {
      runtime,
      definitions: () => runtime.listDefinitions(),
      scan: (bpmnProcessId) => IncidentScans.walk(runtime, StatusReads.scanFilter(bpmnProcessId)),
      countJobs: (filter) => runtime.countJobs(filter),
      countTasks: (filter) => runtime.countOpenTasks(filter),
      countProcessTasks: (named) => ProcessTasks.ofNamed({ runtime }, named),
    }
    if (runtime instanceof C8Runtime) {
      return { ...reads, processes: (keys) => runtime.readProcesses(keys) }
    }
    return reads
  }

  static scanFilter(bpmnProcessId?: string): IncidentFilter {
    return bpmnProcessId === undefined ? {} : { bpmnProcessId: BpmnProcessId(bpmnProcessId) }
  }
}
