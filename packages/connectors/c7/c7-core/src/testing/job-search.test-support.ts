/**
 * The fixtures of `JobSearch`'s tests: a fake port that answers the job reads as the engine does
 * over a list of jobs (the query of `POST /job` and of `GET /job` and its count, the job
 * definitions of their activities, the versions by their ids), and the walk of a search. Under
 * src/testing, which the mutation run leaves out, but no part of the ./testing entry: `files`
 * keeps every `*.test-support.*` out of the tarball.
 */

import type { PageCursor } from "@miragon/pulse-engine-core"
import type { OperationInput } from "../port.js"
import { compareText } from "../records.js"
import { DefinitionReader } from "../runtime/definition-reader.js"
import { type JobFilter, JobSearch } from "../runtime/job-search.js"
import type { JobSummary } from "../runtime/job-rows.js"
import { omit } from "../util.js"
import { fakePort } from "./fake-port.js"

/** A job as the engine holds it: its row and what only the engine's query reads. */
export interface FakeJob {
  readonly id: string
  readonly retries: number
  readonly processInstanceId?: string
  readonly processDefinitionId?: string
  readonly processDefinitionKey?: string
  readonly failedActivityId?: string
  readonly exceptionMessage?: string
  readonly createTime?: string
  readonly tenantId?: string
  /** The activity of the job's definition (`activityId` of the query); no field of the row. */
  readonly at?: string
  /**
   * The type of the job's definition; a timer's job is a `timer` (`timers` of the query), any
   * other a message (`messages`), a job without a definition among them.
   */
  readonly definitionType?: string
}

export const ORDER_1 = { id: "order:1:a", key: "order", version: 1, name: "Order" }

/** A value of a body as a query spells it, a list joined by commas. */
function textOf(value: unknown): string {
  return Array.isArray(value) ? value.join(",") : String(value)
}

/** The query of a request, its body's fields and lists as a query spells them. */
function criteriaOf({ query, body }: OperationInput): Readonly<Record<string, string>> {
  const fields = [...Object.entries(body ?? {}), ...Object.entries(query)]
  return Object.fromEntries(
    fields.flatMap(([name, value]: [string, unknown]) =>
      value === undefined || name === "sorting" ? [] : [[name, textOf(value)]],
    ),
  )
}

const TIMER_TYPES = new Set(["timer-start-event", "timer-intermediate-transition"])

/** Whether `job` is a timer's, else a message's. */
const isTimer = (job: FakeJob) => TIMER_TYPES.has(job.definitionType ?? "")

/** Whether `job` matches each criterion of a job query, as the engine reads it. */
function matches(job: FakeJob, criteria: Readonly<Record<string, string>>): boolean {
  const tests: Record<string, (value: string) => boolean> = {
    processDefinitionKey: (value) => job.processDefinitionKey === value,
    processDefinitionId: (value) => job.processDefinitionId === value,
    processInstanceId: (value) => job.processInstanceId === value,
    activityId: (value) => job.at === value,
    noRetriesLeft: () => job.retries === 0,
    tenantIdIn: (value) => value.split(",").includes(job.tenantId ?? ""),
    withoutTenantId: () => job.tenantId === undefined,
    timers: () => isTimer(job),
    messages: () => !isTimer(job),
  }
  return Object.entries(criteria).every(([name, value]) => tests[name]?.(value) ?? true)
}

/** The row the engine answers for `job`: what it holds, each absent field null. */
function rowOf(job: FakeJob) {
  const fields = ["processInstanceId", "processDefinitionId", "failedActivityId", "tenantId"]
  const row = omit(omit(job, "at"), "definitionType")
  return { ...Object.fromEntries(fields.map((name) => [name, null])), ...row }
}

/**
 * The jobs a request finds, without retries first and then by id (by id alone where it sorts by
 * `jobId`), in the window it asks for.
 */
function windowOf(jobs: readonly FakeJob[], input: OperationInput) {
  const byId = input.query.sortBy === "jobId"
  const found = jobs
    .filter((job) => matches(job, criteriaOf({ ...input, query: {} })))
    .sort(
      (left, right) => (byId ? 0 : left.retries - right.retries) || compareText(left.id, right.id),
    )
  const first = Number(input.query.firstResult ?? 0)
  return found.slice(first, first + Number(input.query.maxResults ?? found.length)).map(rowOf)
}

/** The definitions of `jobs` as `GET /job-definition` finds them. */
function definitionsOf(jobs: readonly FakeJob[], input: OperationInput) {
  const { activityIdIn, jobType, ...criteria } = criteriaOf(input)
  const found = jobs.filter(
    (job) =>
      matches(job, criteria) &&
      job.definitionType === (jobType ?? job.definitionType) &&
      job.at === (activityIdIn ?? job.at),
  )
  return [...new Set(found.map((job) => job.at))].map((activityId) => ({ activityId }))
}

/** A port that answers the job reads over `jobs` and the versions of `versions` by their ids. */
export function jobPort(jobs: readonly FakeJob[], versions: readonly object[] = [ORDER_1]) {
  return fakePort({
    queryJobs: (input) => windowOf(jobs, input),
    getJobs: (input) => windowOf(jobs, { ...input, body: input.query }),
    getJobsCount: (input) => ({ count: windowOf(jobs, { ...input, body: input.query }).length }),
    getJobDefinitions: (input) => definitionsOf(jobs, input),
    getProcessDefinitions: ({ query }) =>
      versions.filter((version) =>
        (query.processDefinitionIdIn ?? "").split(",").includes((version as { id: string }).id),
      ),
  })
}

/** A search over `port`. */
export function jobSearchOver(port: ReturnType<typeof jobPort>): JobSearch {
  return new JobSearch(port, new DefinitionReader(port))
}

/** Every job `filter` finds, page after page of `limit`, and the cursor of each page after the first. */
export async function walkJobs(
  search: JobSearch,
  filter: JobFilter,
  limit: number,
): Promise<{ readonly items: JobSummary[]; readonly cursors: PageCursor[] }> {
  const items: JobSummary[] = []
  const cursors: PageCursor[] = []
  let after: PageCursor | undefined
  for (;;) {
    const page = await search.search(filter, after === undefined ? { limit } : { limit, after })
    items.push(...page.items)
    if (page.next === undefined) return { items, cursors }
    cursors.push(page.next)
    after = page.next
  }
}
