import type { DefinitionRefData } from "./instance-screen-data.js"

export interface TaskScopeData {
  readonly bpmnProcessId?: string
  readonly tenantId?: string | null
  readonly definitionId?: string
  readonly instanceId?: string
  readonly elementId?: string
}

export interface TaskTotalsData {
  readonly openTasks: number
  readonly openTasksAtLeast?: true
}

export interface TaskRowData {
  readonly id: string
  readonly instanceId?: string
  readonly definition?: DefinitionRefData
  readonly elementId?: string
  readonly elementName?: string
  readonly assignee?: string
  readonly createdAt: string
  readonly dueAt?: string
  readonly followUpAt?: string
  readonly priority?: number
}

export interface TaskListData {
  readonly engine: string
  readonly asOf: string
  readonly scope: TaskScopeData
  readonly totals: TaskTotalsData
  readonly rows: readonly TaskRowData[]
  readonly next: string | null
  readonly part?: true
}
