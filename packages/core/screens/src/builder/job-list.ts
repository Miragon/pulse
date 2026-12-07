import type { JobCount, JobFilter, JobSummary, Page } from "@miragon/pulse-engine-core"
import type {
  JobCountsModel,
  JobListFacts,
  JobListModel,
  JobListReads,
  JobListRequest,
  JobPageReads,
  JobScope,
  JobSegment,
} from "./job-list-model.js"

export class JobList {
  static readonly PAGE_SIZE = 50

  static async read(
    engine: string,
    request: JobListRequest,
    reads: JobListReads,
    now: () => Date,
  ): Promise<JobListModel> {
    const asOf = now()
    const { scope, segment } = request
    const [page, counts] = await Promise.all([
      JobList.page(reads, request),
      JobList.counts(reads, scope),
    ])
    return JobList.of({ engine, asOf, scope, segment, page, counts })
  }

  static page(
    reads: JobPageReads,
    { scope, segment, after }: JobListRequest,
  ): Promise<Page<JobSummary>> {
    return reads.searchJobs(JobList.filterOf(scope, segment), {
      limit: JobList.PAGE_SIZE,
      ...(after === undefined ? {} : { after }),
    })
  }

  static async counts(reads: JobListReads, scope: JobScope): Promise<JobCountsModel> {
    const [all, withoutRetries] = await Promise.all([
      reads.countJobs({ ...scope }),
      reads.countJobs({ ...scope, withoutRetries: true }),
    ])
    return { all, withoutRetries }
  }

  static filterOf(scope: JobScope, segment: JobSegment): JobFilter {
    return segment === "withoutRetries" ? { ...scope, withoutRetries: true } : { ...scope }
  }

  static totalOf({ counts, segment }: Pick<JobListModel, "counts" | "segment">): JobCount {
    return counts[segment]
  }

  static of(facts: JobListFacts): JobListModel {
    return {
      engine: facts.engine,
      asOf: facts.asOf,
      scope: facts.scope,
      segment: facts.segment,
      rows: facts.page.items,
      next: facts.page.next,
      part: facts.page.part === true,
      counts: facts.counts,
    }
  }
}
