import type {
  BpmnProcessId,
  DefinitionId,
  DefinitionRef,
  ElementId,
  InstanceCount,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "@miragon/pulse-engine-core"

declare const task: unique symbol

export type TaskId = string & { readonly [task]: "TaskId" }

export interface TaskFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly instanceId?: InstanceId
  readonly elementId?: ElementId
  readonly tenantId?: TenantId | null
}

export interface OpenTask {
  readonly id: TaskId
  readonly instanceId?: InstanceId
  readonly definition?: DefinitionRef
  readonly elementId?: ElementId
  readonly elementName?: string
  readonly assignee?: string
  readonly createdAt: IsoTimestamp
  readonly dueAt?: IsoTimestamp
  readonly followUpAt?: IsoTimestamp
  readonly priority?: number
}

export type TaskCount = InstanceCount
