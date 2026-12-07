import type { JobCountsData, JobListData, JobSegmentCode } from "../format/job-list-data.js"

type JobFigure = readonly [string | null, number | null, string | null, number]

export interface JobListFiguresData {
  readonly segment: JobSegmentCode
  readonly counts: JobCountsData
  readonly rows: readonly JobFigure[]
  readonly more: boolean
}

export class JobFigures {
  static of(data: JobListData): JobListFiguresData {
    return {
      segment: data.segment,
      counts: data.counts,
      rows: data.rows
        .map(({ definition, elementId, retriesLeft }): JobFigure => [
          definition?.bpmnProcessId ?? null,
          definition?.version ?? null,
          elementId ?? null,
          retriesLeft,
        ])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right), "en")),
      more: data.next !== null,
    }
  }
}
