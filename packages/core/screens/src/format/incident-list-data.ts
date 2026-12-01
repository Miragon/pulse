import type { ProcessRowData } from "./engine-screen-data.js"
import type { ListedProcessData } from "./instance-list-data.js"
import type { DefinitionRefData, IncidentJobData } from "./instance-screen-data.js"

export interface IncidentRowData {
  readonly id: string
  readonly instanceId: string
  readonly definition: DefinitionRefData
  readonly elementId: string
  readonly type: string
  readonly message: string
  readonly createdAt: string
  readonly retriesLeft?: number
  readonly job?: IncidentJobData
}

export interface IncidentTotalsData {
  readonly processes: number
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

export interface IncidentListData {
  readonly engine: string
  readonly asOf: string
  readonly definitionId?: string
  readonly process?: ListedProcessData
  readonly processes: readonly ProcessRowData[] | null
  readonly totals: IncidentTotalsData | null
  readonly rows: readonly IncidentRowData[]
  readonly next: string | null
  readonly part?: true
}
