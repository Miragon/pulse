import type {
  DefinitionId,
  DefinitionSummary,
  Incident,
  Page,
  PageCursor,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"

export type IncidentPageReads = Pick<ProcessRuntime, "searchIncidents">

export type IncidentListReads = Pick<ProcessRuntime, "searchIncidents" | "listDefinitions">

export interface IncidentListRequest {
  readonly definitionId?: DefinitionId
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
  readonly page: Page<Incident>
  readonly definitions: readonly DefinitionSummary[] | undefined
}

export interface IncidentListModel {
  readonly engine: string
  readonly asOf: Date
  readonly definitionId: DefinitionId | undefined
  readonly processes: readonly DefinitionSummary[] | undefined
  readonly totals: IncidentTotalsModel | undefined
  readonly rows: readonly Incident[]
  readonly next: PageCursor | undefined
  readonly part: boolean
}
