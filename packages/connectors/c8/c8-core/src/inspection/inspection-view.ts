import type { WaitStateKind } from "@miragon/pulse-engine-core"
import type { InstanceStateWord } from "../mapping/state-words.js"

export interface InspectedWait {
  readonly processInstanceId?: string
  readonly activityId: string
  readonly activityName?: string
  readonly activityType: null
  readonly attachedTo?: string
  readonly since?: string
  readonly incidentId?: string
  readonly kind: WaitStateKind
  readonly jobId?: string | null
  readonly taskId?: string | null
  readonly assignee?: string
  readonly due?: string
  readonly taskType?: string
  readonly retries?: number
  readonly dueDate?: string
  readonly eventName?: string
  readonly correlationKey?: string
  readonly description?: string
}

export interface InspectedIncident<Trace> {
  readonly id: string
  readonly type: string
  readonly activityId: string
  readonly processInstanceId?: string
  readonly message?: string
  readonly rootCause?: string
  readonly jobId?: string
  readonly since: string
  readonly stacktrace?: Trace
}

export interface InspectedChild {
  readonly id: string
  readonly parentId: string
  readonly key: string
  readonly tenantId?: string
  readonly state: InstanceStateWord
}

export interface InspectedStep {
  readonly activityId: string
  readonly activityName?: string
  readonly activityType: null
  readonly startTime: string
  readonly endTime?: string
  readonly durationMs?: number
  readonly canceled?: true
}

export interface InspectedHead {
  readonly id: string
  readonly businessKey?: string
  readonly definition: {
    readonly key: string
    readonly version: number
    readonly name?: string
    readonly tenantId?: string
    readonly id: string
  }
  readonly state: InstanceStateWord
  readonly startTime?: string
  readonly endTime?: string
  readonly durationMs?: number
  readonly parentId?: string
  readonly rootId?: null
}

export interface ClusterInspectionView<Trace> extends InspectedHead {
  readonly waitingAt: readonly InspectedWait[]
  readonly incidents: readonly InspectedIncident<Trace>[]
  readonly children?: readonly InspectedChild[]
  readonly variables?: Readonly<Record<string, unknown>>
  readonly timeline?: readonly InspectedStep[]
  readonly unread: readonly string[]
  readonly truncated?: readonly string[]
}
