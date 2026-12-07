import type {
  JobCount,
  JobFilter,
  JobSummary,
  Page,
  PageCursor,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"

export type JobPageReads = Pick<ProcessRuntime, "searchJobs">

export type JobListReads = Pick<ProcessRuntime, "searchJobs" | "countJobs">

export type JobSegment = "all" | "withoutRetries"

export type JobScope = Omit<JobFilter, "withoutRetries">

export interface JobListRequest {
  readonly scope: JobScope
  readonly segment: JobSegment
  readonly after?: PageCursor
}

export type JobCountsModel = Readonly<Record<JobSegment, JobCount>>

export interface JobListFacts {
  readonly engine: string
  readonly asOf: Date
  readonly scope: JobScope
  readonly segment: JobSegment
  readonly page: Page<JobSummary>
  readonly counts: JobCountsModel
}

export interface JobListModel {
  readonly engine: string
  readonly asOf: Date
  readonly scope: JobScope
  readonly segment: JobSegment
  readonly rows: readonly JobSummary[]
  readonly next: PageCursor | undefined
  readonly part: boolean
  readonly counts: JobCountsModel
}
