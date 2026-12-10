import type {
  BpmnProcessId,
  DefinitionRef,
  DefinitionSummary,
  ElementId,
  Incident,
  IncidentCause,
  IncidentCount,
  IncidentFilter,
  IsoTimestamp,
  TenantId,
} from "@miragon/pulse-engine-core"
import type { CauseUnreadCode } from "../format/cause-list-data.js"

export interface CauseIncident extends Omit<Incident, "definition"> {
  readonly definition: Omit<DefinitionRef, "version"> & { readonly version?: number }
}

export interface IncidentScan {
  readonly items: readonly CauseIncident[]
  readonly truncated: boolean
}

export interface CauseListReads {
  listDefinitions(): Promise<readonly DefinitionSummary[]>
  newestIncidents(filter: IncidentFilter, limit: number): Promise<IncidentScan>
  countIncidents(filter: IncidentFilter): Promise<IncidentCount>
}

export interface CauseFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly tenantId?: TenantId | null
  readonly elementId?: ElementId
  readonly type?: string
  readonly signature?: string
  readonly before?: IsoTimestamp
  readonly search?: string
}

export interface CauseListRequest {
  readonly limit: number
  readonly filter?: CauseFilter
  readonly after?: string
  readonly unread?: readonly CauseUnreadCode[]
}

export interface CausePageFacts {
  readonly engine: string
  readonly asOf: Date
  readonly request: CauseListRequest
  readonly scan: IncidentScan
}

export interface CauseListFacts extends CausePageFacts {
  readonly definitions: readonly DefinitionSummary[]
  readonly atElement?: IncidentCount | null | undefined
}

export interface CauseReadModel {
  readonly limit: number
  readonly incidents: number
  readonly complete: boolean
  readonly olderBefore: IsoTimestamp | undefined
  readonly lastHourExact: boolean
}

export interface CauseHeadModel {
  readonly bpmnProcessId: BpmnProcessId
  readonly tenantId: TenantId | null
  readonly name: string | undefined
  readonly running: number | undefined
  readonly withIncident: number | undefined
  readonly incidents: number
  readonly incidentsAtLeast: boolean
  readonly unlisted: boolean
  readonly read: number
  readonly lastHour: number
  readonly moreCauses: number
}

export interface CauseGroupModel {
  readonly cause: IncidentCause
  readonly newest: CauseIncident
  readonly count: number
  readonly lastHour: number
}

export interface CauseTotalsModel {
  readonly processes: number
  readonly incidents: number
  readonly incidentsAtLeast: boolean
  readonly lastHour: number
}

export interface CauseGroupsModel {
  readonly heads: readonly CauseHeadModel[]
  readonly groups: readonly CauseGroupModel[]
  readonly types: readonly string[]
  readonly totals: CauseTotalsModel
}

export interface CauseRowsModel {
  readonly atElement?: IncidentCount | null | undefined
  readonly rows: readonly CauseIncident[]
  readonly next: string | undefined
}

export interface CauseListModel {
  readonly engine: string
  readonly asOf: Date
  readonly filter: CauseFilter
  readonly read: CauseReadModel
  readonly list: CauseGroupsModel | undefined
  readonly cause?: CauseRowsModel
  readonly unread: readonly CauseUnreadCode[]
}
