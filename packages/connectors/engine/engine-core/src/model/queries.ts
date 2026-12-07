import type {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  PageCursor,
  TenantId,
} from "./ids.js"

export interface InstanceFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly lifecycle?: "running" | "ended"
  readonly withIncident?: boolean
  readonly businessKey?: string
  readonly activeElementId?: ElementId
  readonly instanceIds?: readonly InstanceId[]
  readonly variables?: readonly VariableCondition[]
  readonly startedAfter?: IsoTimestamp
  readonly startedBefore?: IsoTimestamp
  readonly endedAfter?: IsoTimestamp
  readonly endedBefore?: IsoTimestamp
  readonly tenantId?: TenantId | null
}

export type VariableComparison = "equals" | "notEquals" | "greaterThan" | "lessThan"

export type VariableCondition =
  | {
      readonly name: string
      readonly operator: VariableComparison
      readonly valueJson: string
    }
  | {
      readonly name: string
      readonly operator: VariableComparison
      readonly at: IsoTimestamp
    }
  | {
      readonly name: string
      readonly operator: "like"
      readonly pattern: string
    }

export type VariableConditionKind = "ordering" | "date"

export interface InstanceCount {
  readonly count: number
  readonly atLeast?: true
}

export type IncidentCount = InstanceCount

export interface IncidentFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly instanceId?: InstanceId
  readonly elementId?: ElementId
  readonly type?: string
  readonly createdAfter?: IsoTimestamp
  readonly createdBefore?: IsoTimestamp
  readonly tenantId?: TenantId | null
}

export interface JobFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly tenantId?: TenantId | null
  readonly instanceId?: InstanceId
  readonly elementId?: ElementId
  readonly withoutRetries?: true
}

export type JobCount = InstanceCount

export interface TaskFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly instanceId?: InstanceId
  readonly elementId?: ElementId
  readonly tenantId?: TenantId | null
}

export type TaskCount = InstanceCount

export interface PageRequest {
  readonly limit: number
  readonly after?: PageCursor
}

export interface Page<Item> {
  readonly items: readonly Item[]
  readonly next?: PageCursor
  readonly part?: true
}
