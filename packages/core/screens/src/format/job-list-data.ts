import type { DefinitionRefData } from "./instance-screen-data.js"

export type JobSegmentCode = "all" | "withoutRetries"

export interface JobScopeData {
  readonly bpmnProcessId?: string
  readonly tenantId?: string | null
  readonly definitionId?: string
  readonly instanceId?: string
  readonly elementId?: string
}

export type JobCountsData = Readonly<Record<JobSegmentCode, number>> & {
  readonly atLeast?: readonly JobSegmentCode[]
}

export interface JobRowData {
  readonly id: string
  readonly instanceId?: string
  readonly definition?: DefinitionRefData
  readonly elementId?: string
  readonly retriesLeft: number
  readonly message?: string
  readonly createdAt?: string
}

export interface JobListData {
  readonly engine: string
  readonly asOf: string
  readonly scope: JobScopeData
  readonly segment: JobSegmentCode
  readonly counts: JobCountsData
  readonly rows: readonly JobRowData[]
  readonly next: string | null
  readonly part?: true
}
