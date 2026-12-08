import { BpmnProcessId, type IncidentFilter, type ProcessRuntime } from "@miragon/pulse-engine-core"
import type { ClusterStatusReads } from "./cluster-status.js"
import { IncidentScans } from "./incident-scans.js"

export class StatusReads {
  static over(runtime: ProcessRuntime): ClusterStatusReads {
    return {
      runtime,
      definitions: () => runtime.listDefinitions(),
      scan: (bpmnProcessId) => IncidentScans.walk(runtime, StatusReads.scanFilter(bpmnProcessId)),
      countJobs: (filter) => runtime.countJobs(filter),
      countTasks: (filter) => runtime.countOpenTasks(filter),
    }
  }

  static scanFilter(bpmnProcessId?: string): IncidentFilter {
    return bpmnProcessId === undefined ? {} : { bpmnProcessId: BpmnProcessId(bpmnProcessId) }
  }
}
