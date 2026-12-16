/**
 * The jobs of an engine's job executor (asynchronous continuations, timers; external tasks are no
 * jobs), searched and counted, those without retries apart (`noRetriesLeft`): `POST /job`
 * (`queryJobs`) sorted by retries and then by id, the order of the jobs panel, which is total, so
 * every row is a run of its own for `TiedPages`, paged by offset; `GET /job/count`
 * (`getJobsCount`). An element of the filter is the diagram's: every job at it, by the activity of
 * the job's definition (`activityId`), and at its multi-instance body, two lists the page merges
 * (`ElementLists`) and the count sums. A tenant of the filter is one tenant's runs (`tenantBody`).
 * Each page reads the versions its jobs run by their ids, once (`refsOf`).
 *
 * Camunda 7 has no filter that leaves out the jobs outside any process instance (a batch's, the
 * history cleanup's, a timer start event's, a signal start event's an asynchronous throw left), so
 * an engine-wide read holds them, naming no instance. A filter that names a process, a version, an
 * element or an instance leaves them out: its pages drop such rows and fill from further windows,
 * and its count leaves them out by the scope it names. An instance's count is the engine's. An
 * element's is the engine's less its timer start event's jobs: the element filter finds a job by
 * its definition's activity, and a signal start event's job has no definition, so of the jobs it
 * finds only a timer start event's runs outside any instance. A process's or a version's count
 * adds its timers, the engine's count less the timer start events' jobs, to its messages, walked
 * by id 500 a request, those in an instance counted, a lower bound past 5,000 (`atLeast`): a
 * signal start event's job is a message that the engine counts in its process and version and
 * that no count apart finds. A process's timers outside any instance are its timer start events'
 * (a scheduled suspension's names no process), read from the job definitions of the scope's timer
 * start events (`timer-start-event`) and the timer jobs at each one's element; the history
 * cleanup's job, neither timer nor message, belongs to no process.
 */

import type { JobCount, JobFilter, JobSummary, Page, PageRequest } from "@miragon/pulse-engine-core"
import { tenantBody, tenantPortQuery } from "../filters.js"
import { JsonView } from "../json-view.js"
import { multiInstanceBodyOf } from "../multi-instance-body.js"
import { type EnginePort, PAGE_SIZE, PARALLEL, type Query } from "../port.js"
import { compareText } from "../records.js"
import { queryInput } from "../requests.js"
import { type TiedRead, TiedPages } from "../tied-pages.js"
import { compact, mapLimit } from "../util.js"
import type { DefinitionReader } from "./definition-reader.js"
import { ElementLists } from "./element-lists.js"
import { definitionIdOf, engineIdOf } from "./engine-ids.js"
import { type JobRow, jobRowsOf, jobSummaryOf, versionIdsOf } from "./job-rows.js"

/** Without retries first, then by id: total, since an id is unique. */
const JOB_ORDER = [
  { sortBy: "jobRetries", sortOrder: "asc" },
  { sortBy: "jobId", sortOrder: "asc" },
] as const

/** The type of a timer start event's job definition. */
const TIMER_START = "timer-start-event"

/** The most message jobs the count of a process or a version walks before it is a lower bound. */
const MOST_WALKED = 10 * PAGE_SIZE

/** The order of that walk: by id alone, which no run of a job moves. */
const BY_ID = { sortBy: "jobId", sortOrder: "asc" } as const

/** The lists of an element's jobs: its own and its multi-instance body's (`activitiesOf`). */
const ELEMENT_LISTS = 2

/**
 * Whether `after` is a cursor of the job search of `filter`, which a surface checks a cursor a
 * caller typed by before it reads: without an element a row's place in its order without ties
 * (`TiedPages`), at an element the places of its list and its body's (`ElementLists`). The search
 * fails any other with a `RangeError`.
 */
export function isJobCursor(after: string, filter: Pick<JobFilter, "elementId"> = {}): boolean {
  return filter.elementId === undefined
    ? TiedPages.isCursor(after)
    : ElementLists.isCursor(after, ELEMENT_LISTS)
}

/** Whether `row` runs in a process instance. */
function inAnInstance(row: JobRow): boolean {
  return row.processInstanceId !== undefined
}

/** Whether `left` comes before `right` in `JOB_ORDER`. */
function precedes(left: JobRow, right: JobRow): boolean {
  if (left.retries !== right.retries) return left.retries < right.retries
  return compareText(left.id, right.id) < 0
}

/** Whether `filter` names a process, a version, an element or an instance. */
function isScoped(filter: JobFilter): boolean {
  const { bpmnProcessId, definitionId, elementId, instanceId } = filter
  return [bpmnProcessId, definitionId, elementId, instanceId].some((value) => value !== undefined)
}

/** Whether `filter` names a process or a version, and neither an element nor an instance. */
function isProcessWide(filter: JobFilter): boolean {
  const { bpmnProcessId, definitionId, elementId, instanceId } = filter
  const named = bpmnProcessId !== undefined || definitionId !== undefined
  return named && elementId === undefined && instanceId === undefined
}

/** The activities whose jobs `filter` finds: its element's and its body's, else any. */
function activitiesOf(filter: JobFilter): readonly (string | undefined)[] {
  const { elementId } = filter
  return elementId === undefined ? [undefined] : [elementId, multiInstanceBodyOf(elementId)]
}

/** The process, version and instance of `filter` as the job query names them. */
function scopeOf(filter: JobFilter) {
  const { bpmnProcessId, definitionId, instanceId } = filter
  return compact({
    processDefinitionKey: bpmnProcessId === undefined ? undefined : definitionIdOf(bpmnProcessId),
    processDefinitionId: definitionId === undefined ? undefined : definitionIdOf(definitionId),
    processInstanceId: instanceId === undefined ? undefined : engineIdOf(instanceId),
  })
}

/** `filter` at `activityId` as the body of `POST /job` spells it, sorted by `JOB_ORDER`. */
function bodyOf(filter: JobFilter, activityId: string | undefined) {
  return {
    ...scopeOf(filter),
    ...compact({ activityId, noRetriesLeft: filter.withoutRetries }),
    ...(filter.tenantId === undefined ? {} : tenantBody(filter.tenantId)),
    sorting: JOB_ORDER,
  }
}

/** `filter` at `activityId` as the query of `GET /job` and `GET /job/count` spells it. */
function queryOf(filter: JobFilter, activityId: string | undefined): Query {
  return {
    ...scopeOf(filter),
    activityId,
    noRetriesLeft: filter.withoutRetries === undefined ? undefined : "true",
    ...(filter.tenantId === undefined ? {} : tenantPortQuery(filter.tenantId)),
  }
}

/** The query of the job definitions of the timer start events in the scope of `filter`. */
function timerStartsOf(filter: JobFilter): Query {
  const { processDefinitionKey, processDefinitionId } = scopeOf(filter)
  return {
    processDefinitionKey,
    processDefinitionId,
    activityIdIn: filter.elementId,
    jobType: TIMER_START,
    ...(filter.tenantId === undefined ? {} : tenantPortQuery(filter.tenantId)),
  }
}

/** The elements `items`, job definitions of a list answer, name, each once. */
function elementsOf(items: readonly unknown[]): string[] {
  const named = items.map((item) =>
    JsonView.of(item, "job definition").optionalString("activityId"),
  )
  return [...new Set(named.filter((activityId) => activityId !== undefined))]
}

/** Searches and counts the jobs of an engine over its port. */
export class JobSearch {
  constructor(
    private readonly port: EnginePort,
    private readonly definitions: DefinitionReader,
  ) {}

  /** A page of the jobs `filter` finds, without retries first, then by id. */
  async search(filter: JobFilter, page: PageRequest): Promise<Page<JobSummary>> {
    const lists = activitiesOf(filter).map((activityId) => this.read(filter, activityId))
    const found = await new ElementLists(precedes).page(lists, page)
    const versions = await this.definitions.refsOf(versionIdsOf(found.items))
    return { ...found, items: found.items.map((row) => jobSummaryOf(row, versions)) }
  }

  /** How many jobs `filter` finds, as its search lists them. */
  async count(filter: JobFilter): Promise<JobCount> {
    if (isProcessWide(filter)) return this.countOfProcess(filter)
    const [counts, starts] = await Promise.all([
      Promise.all(
        activitiesOf(filter).map((activityId) => this.counted(queryOf(filter, activityId))),
      ),
      this.timerStartJobs(filter),
    ])
    const counted = counts.reduce((sum, count) => sum + count, 0)
    return { count: Math.max(0, counted - starts) }
  }

  /** The rows of a window of the jobs `filter` finds at `activityId`, kept where its scope is. */
  private read(filter: JobFilter, activityId: string | undefined): TiedRead<JobRow> {
    const body = bodyOf(filter, activityId)
    const scoped = isScoped(filter)
    return async ({ firstResult, maxResults }) => {
      const query = { firstResult: String(firstResult), maxResults: String(maxResults) }
      const answer = await this.port.json("queryJobs", { pathArgs: [], query, body })
      return jobRowsOf(answer).map((row) => ({
        key: row.id,
        id: row.id,
        item: scoped && !inAnInstance(row) ? undefined : row,
      }))
    }
  }

  /**
   * The count of a process or a version: its timers, the engine's count less its timer start
   * events' jobs, and its messages walked, those in an instance counted.
   */
  private async countOfProcess(filter: JobFilter): Promise<JobCount> {
    const scope = queryOf(filter, undefined)
    const [timers, starts, messages] = await Promise.all([
      this.counted({ ...scope, timers: "true" }),
      this.timerStartJobs(filter),
      this.port.list("getJobs", { ...scope, messages: "true", ...BY_ID }, MOST_WALKED),
    ])
    const inInstances = jobRowsOf(messages.items).filter(inAnInstance).length
    const count = Math.max(0, timers - starts) + inInstances
    return messages.truncated ? { count, atLeast: true } : { count }
  }

  private async counted(query: Query): Promise<number> {
    const answer = await this.port.json("getJobsCount", queryInput(query))
    return JsonView.of(answer, "job count").requiredNumber("count")
  }

  /**
   * The jobs of timer start events the engine counts in the scope of `filter`, outside any
   * instance: none without a scope or in an instance's.
   */
  private async timerStartJobs(filter: JobFilter): Promise<number> {
    if (!isScoped(filter) || filter.instanceId !== undefined) return 0
    const starts = await this.port.list("getJobDefinitions", timerStartsOf(filter))
    const listed = await mapLimit(elementsOf(starts.items), PARALLEL, (activityId) =>
      this.port.list("getJobs", { ...queryOf(filter, activityId), timers: "true" }),
    )
    const rows = jobRowsOf(listed.flatMap(({ items }) => items))
    return rows.filter((row) => !inAnInstance(row)).length
  }
}
