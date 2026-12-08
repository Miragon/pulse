import type { IncidentRowData } from "./incident-list-data.js"
import type { DefinitionRefData } from "./instance-screen-data.js"

export type CauseUnreadCode = "outsideAnyProcess" | "noProcessListed"

export interface CauseFilterData {
  readonly bpmnProcessId?: string
  readonly tenantId?: string | null
  readonly elementId?: string
  readonly type?: string
  readonly signature?: string
  readonly before?: string
  readonly search?: string
}

export interface CauseReadData {
  readonly limit: number
  readonly incidents: number
  readonly complete: boolean
  readonly olderBefore: string | null
}

export interface CauseTotalsData {
  readonly processes: number
  readonly incidents: number
  readonly incidentsAtLeast?: true
  readonly lastHour: number
  readonly lastHourAtLeast?: true
}

export interface CauseProcessData {
  readonly bpmnProcessId: string
  readonly tenantId?: string
  readonly name?: string
  readonly running?: number
  readonly withIncident?: number
  readonly incidents: number
  readonly incidentsAtLeast?: true
  readonly unlisted?: true
  readonly read: number
  readonly lastHour: number
  readonly lastHourAtLeast?: true
  readonly moreCauses: number
}

export interface CauseNewestData {
  readonly incidentId: string
  readonly instanceId: string
  readonly definitionId: string
  readonly version?: number
  readonly createdAt: string
}

export interface CauseGroupData {
  readonly bpmnProcessId: string
  readonly tenantId?: string
  readonly elementId: string
  readonly type: string
  readonly signature: string
  readonly key: string
  readonly message: string
  readonly rootCause?: string
  readonly count: number
  readonly countAtLeast?: true
  readonly lastHour: number
  readonly lastHourAtLeast?: true
  readonly newest: CauseNewestData
}

export interface CauseDefinitionData extends Omit<DefinitionRefData, "version"> {
  readonly version?: number
}

export interface CauseIncidentData extends Omit<IncidentRowData, "definition"> {
  readonly definition: CauseDefinitionData
}

export interface CauseCountData {
  readonly count: number
  readonly atLeast?: true
}

export interface CauseRowsData {
  readonly atElement?: CauseCountData | null
  readonly rows: readonly CauseIncidentData[]
  readonly next: string | null
}

export interface CauseListData {
  readonly engine: string
  readonly asOf: string
  readonly filter: CauseFilterData
  readonly read: CauseReadData
  readonly totals: CauseTotalsData | null
  readonly processes: readonly CauseProcessData[] | null
  readonly groups: readonly CauseGroupData[] | null
  readonly types: readonly string[] | null
  readonly cause?: CauseRowsData
  readonly unread?: readonly CauseUnreadCode[]
}
