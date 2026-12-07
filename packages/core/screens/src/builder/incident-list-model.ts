import type {
  DefinitionId,
  DefinitionSummary,
  Incident,
  IncidentFilter,
  Page,
  PageCursor,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { ProcessInTenant } from "./instance-list-model.js"

export type IncidentPageReads = Pick<ProcessRuntime, "searchIncidents">

export type IncidentListReads = Pick<ProcessRuntime, "searchIncidents" | "listDefinitions">

export type IncidentListFilter = Pick<
  IncidentFilter,
  "instanceId" | "elementId" | "type" | "createdAfter" | "createdBefore"
>

export interface IncidentListRequest {
  readonly definitionId?: DefinitionId
  readonly process?: ProcessInTenant
  readonly filter?: IncidentListFilter
  readonly after?: PageCursor
}

export interface IncidentTotalsModel {
  readonly processes: number
  readonly incidents: number
  readonly incidentsAtLeast: boolean
}

export interface IncidentListFacts {
  readonly engine: string
  readonly asOf: Date
  readonly definitionId?: DefinitionId | undefined
  readonly process?: ProcessInTenant | undefined
  readonly page: Page<Incident>
  readonly definitions: readonly DefinitionSummary[] | undefined
}

export interface IncidentListModel {
  readonly engine: string
  readonly asOf: Date
  readonly definitionId: DefinitionId | undefined
  readonly process?: ProcessInTenant
  readonly processes: readonly DefinitionSummary[] | undefined
  readonly totals: IncidentTotalsModel | undefined
  readonly rows: readonly Incident[]
  readonly next: PageCursor | undefined
  readonly part: boolean
}
