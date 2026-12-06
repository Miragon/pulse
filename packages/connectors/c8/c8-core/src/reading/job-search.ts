import type { Page, PageRequest } from "@miragon/pulse-engine-core"
import type { VersionAsked } from "../mapping/definition-lookup.js"
import { JobFilters } from "../mapping/job-filters.js"
import { JobSummaries } from "../mapping/job-summaries.js"
import type { JobCount, JobFilter, JobSummary } from "../model/jobs.js"
import type { CamundaClient, JobRowView } from "../rest/index.js"
import type { DefinitionRefsCache } from "./definition-refs-cache.js"
import { RefilledPages } from "./refilled-pages.js"

const SKIPPED = "open jobs that name no version it answers"

interface Versioned {
  readonly view: JobRowView
  readonly version: VersionAsked
}

export class JobSearch {
  constructor(
    private readonly client: CamundaClient,
    private readonly definitions: DefinitionRefsCache,
  ) {}

  async search(filter: JobFilter, page: PageRequest): Promise<Page<JobSummary>> {
    const query = JobFilters.of(filter)
    if (query === undefined) {
      return { items: [] }
    }
    return RefilledPages.of(
      {
        skipped: SKIPPED,
        read: (window) => this.client.jobs(query, window),
        named: (views: readonly JobRowView[]) => this.jobsOf(views),
      },
      page,
    )
  }

  async count(filter: JobFilter): Promise<JobCount> {
    const query = JobFilters.of(filter)
    if (query === undefined) {
      return { count: 0 }
    }
    const answer = await this.client.jobs(query, { limit: 0 })
    return answer.capped ? { count: answer.total, atLeast: true } : { count: answer.total }
  }

  private async jobsOf(views: readonly JobRowView[]): Promise<JobSummary[]> {
    const versioned = views.flatMap((view): Versioned[] => {
      const version = JobSummaries.versionOf(view)
      return version === undefined ? [] : [{ view, version }]
    })
    const definitions = await this.definitions.ofEach(versioned.map(({ version }) => version))
    return versioned.flatMap(({ view, version }) => {
      const definition = definitions.get(version.key)
      return definition === undefined ? [] : [JobSummaries.of(view, definition)]
    })
  }
}
