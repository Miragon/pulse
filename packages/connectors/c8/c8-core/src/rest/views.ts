import type { PresentFields } from "./present.js"

export interface TopologyView {
  readonly gatewayVersion: string
}

export type DefinitionView = {
  readonly key: string
  readonly bpmnProcessId: string
  readonly version: number
} & PresentFields<{
  readonly tenantId: string | undefined
  readonly name: string | undefined
  readonly versionTag: string | undefined
  readonly state: string | undefined
}>

export type ProcessStatisticsView = {
  readonly bpmnProcessId: string
  readonly withoutIncident: number
  readonly withIncident: number
} & PresentFields<{
  readonly tenantId: string | undefined
}>

export type VersionStatisticsView = {
  readonly key: string
  readonly withoutIncident: number
  readonly withIncident: number
} & PresentFields<{
  readonly tenantId: string | undefined
}>

export interface ElementStatisticsView {
  readonly elementId: string
  readonly active: number
  readonly incidents: number
}

export type InstanceView = {
  readonly key: string
  readonly definitionKey: string
  readonly bpmnProcessId: string
  readonly version: number
  readonly state: string
  readonly hasIncident: boolean
} & PresentFields<{
  readonly tenantId: string | undefined
  readonly definitionName: string | undefined
  readonly startedAt: string | undefined
  readonly endedAt: string | undefined
  readonly parentKey: string | undefined
  readonly parentElementKey: string | undefined
  readonly rootKey: string | undefined
  readonly businessId: string | undefined
}>

export type ElementInstanceView = {
  readonly key: string
  readonly elementId: string
  readonly type: string
  readonly state: string
  readonly startedAt: string
} & PresentFields<{
  readonly name: string | undefined
  readonly endedAt: string | undefined
  readonly incidentKey: string | undefined
}>

export type JobView = {
  readonly key: string
  readonly type: string
  readonly state: string
} & PresentFields<{
  readonly kind: string | undefined
  readonly elementInstanceKey: string | undefined
  readonly retries: number | undefined
  readonly createdAt: string | undefined
  readonly definitionKey: string | undefined
  readonly bpmnProcessId: string | undefined
  readonly tenantId: string | undefined
  readonly elementId: string | undefined
  readonly message: string | undefined
  readonly endedAt: string | undefined
  readonly assignee: string | undefined
  readonly dueDate: string | undefined
}>

export type JobRowView = JobView & {
  readonly instanceKey: string
  readonly retries: number
  readonly failedWithRetriesLeft: boolean
}

export type UserTaskView = {
  readonly elementInstanceKey: string
} & PresentFields<{
  readonly assignee: string | undefined
  readonly dueDate: string | undefined
  readonly key: string | undefined
  readonly elementId: string | undefined
  readonly name: string | undefined
  readonly instanceKey: string | undefined
  readonly definitionKey: string | undefined
  readonly bpmnProcessId: string | undefined
  readonly version: number | undefined
  readonly definitionName: string | undefined
  readonly tenantId: string | undefined
  readonly createdAt: string | undefined
  readonly followUpDate: string | undefined
  readonly priority: number | undefined
}>

export type UserTaskRowView = UserTaskView & {
  readonly key: string
  readonly elementId: string
  readonly instanceKey: string
  readonly definitionKey: string
  readonly bpmnProcessId: string
  readonly version: number
  readonly createdAt: string
}

export type MessageSubscriptionView = {
  readonly elementInstanceKey: string
  readonly elementId: string
} & PresentFields<{
  readonly messageName: string | undefined
  readonly correlationKey: string | undefined
}>

export type IncidentView = {
  readonly key: string
  readonly instanceKey: string
  readonly definitionKey: string
  readonly bpmnProcessId: string
  readonly elementId: string
  readonly type: string
  readonly message: string
  readonly createdAt: string
  readonly state: string
} & PresentFields<{
  readonly elementInstanceKey: string | undefined
  readonly jobKey: string | undefined
  readonly tenantId: string | undefined
}>

export interface VariableView {
  readonly name: string
  readonly value: string
  readonly truncated: boolean
  readonly scopeKey: string
  readonly instanceKey: string
}

export interface SearchPage<Item> {
  readonly items: readonly Item[]
  readonly total: number
  readonly capped: boolean
  readonly endCursor?: string
}

export interface Rows<Item> {
  readonly items: readonly Item[]
  readonly cut: boolean
}

export interface Window {
  readonly limit: number
  readonly after?: string
}

export type SearchFilter = Readonly<Record<string, unknown>>
