/**
 * The cockpit's jobs of a Camunda 8 cluster (slice J4 of #841; owner decision Q4 a of #767): the
 * shared screens' job list (`JobList` of @miragon/pulse-screens/builder) over the engine contract's
 * jobs (`searchJobs`, `countJobs`, J3) mapped into the cockpit's view model, which Camunda 7's
 * builder (`buildJobPanelData`) fills from the job executor: a page of 50 of the listed segment
 * (every open job, or with `failedOnly` those without retries), those without retries first, then
 * by key, and the count of either segment whichever lists. What a job is follows the engine: a
 * cluster's jobs of every kind, open while they have no end and threw no error (engine-core's
 * README). The page and both counts are primary, as on Camunda 7: a failed read fails the call,
 * never a list of zeros; a count the cluster stopped at is a lower bound (`*AtLeast`). A key's jobs
 * span its process in every tenant, or in the one the view names (`onlyTenant`, null for none), as
 * Camunda 7's do; a key the cluster has no version of there is refused (`UNKNOWN_PROCESS`), never a
 * list of zeros, by the process its key names on every surface (`listedProcessOf`, on its floor).
 * An element's and a process's names are an enrichment through the one XML cache
 * (`namesOfVersions`): where a diagram is unread they are null and the ids stand in. A cluster's job
 * names no due date, suspension or priority (null), one created before 8.9 no creation time. What
 * a cluster cannot answer, an offset (`firstResult` past the first page, or beside `after`) and a
 * page of another size than 50, is refused with words before anything is read, never dropped. The
 * list pages by the cursor of the page before (`after`, from its `next`). Its first page with its
 * counts stands on the floor of 30 s per engine and arguments every caller shares
 * (`screen-floor.ts`); a later page is read anew, its counts with it.
 */

import {
  BpmnProcessId,
  type InstanceId,
  type JobSummary,
  PageCursor,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { JobList, type JobListModel, type JobScope } from "@miragon/pulse-screens/builder"
import type { JobsFeedArgs } from "../../feed-contracts.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { JobPanelData, ListTenant } from "../../view-models.js"
import {
  elementNameIn,
  type NamesByDefinition,
  namesOfVersions,
  processNameIn,
} from "../definition-info.js"
import { listedProcessOf, UnknownProcessError } from "../screens/listed-process.js"
import { screenFloor } from "../screens/screen-floor.js"

type Job = JobPanelData["jobs"][number]

/** The counts of the view model: each segment's, and which of them are lower bounds. */
type Counted = Pick<
  JobPanelData,
  | "totalCount"
  | "allCount"
  | "failedCount"
  | "totalCountAtLeast"
  | "allCountAtLeast"
  | "failedCountAtLeast"
>

const PAGE = String(JobList.PAGE_SIZE)

/** The refusal of what the cluster `engine` cannot answer: no retry changes it. */
function refusal(engine: ResolvedContractEngine, what: string): RuntimeError {
  return new RuntimeError(
    "unsupported",
    `Engine "${engine.engineId}" is a Camunda 8 cluster, which ${what}.`,
  )
}

/** Refuses what the cluster cannot answer, before anything is read. */
function refuseUnanswerable(engine: ResolvedContractEngine, args: JobsFeedArgs) {
  if (args.firstResult !== undefined && (args.after !== undefined || args.firstResult > 0)) {
    throw refusal(
      engine,
      "pages its jobs by the cursor of the page before: a later page is read with after, from the next of the page before, never with firstResult",
    )
  }
  if (args.maxResults !== undefined && args.maxResults !== JobList.PAGE_SIZE) {
    throw refusal(engine, `lists its jobs ${PAGE} a page: maxResults is ${PAGE} or left out`)
  }
}

/** The tenant a list of a key's jobs is narrowed to: only beside a key, as on Camunda 7. */
function tenantOf(args: JobsFeedArgs): ListTenant | undefined {
  return args.processDefinitionKey ? args.onlyTenant : undefined
}

/**
 * The jobs `args` scope on `engine` over `runtime`: the whole engine's without a key; a key's in
 * every tenant, or in the one the view names, refused where the cluster has no version of it there.
 */
async function scopeOf(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  args: JobsFeedArgs,
): Promise<JobScope> {
  const key = args.processDefinitionKey
  if (!key) return {}
  const onlyTenant = tenantOf(args)
  const tenantId = typeof onlyTenant === "string" ? onlyTenant : undefined
  const listed = await listedProcessOf(engine, runtime, {
    process: key,
    tenantId,
    after: args.after,
  })
  if (onlyTenant === null && listed.tenantId !== null) {
    throw new UnknownProcessError(key, null, engine.engineId)
  }
  const bpmnProcessId = BpmnProcessId(key)
  return onlyTenant === undefined ? { bpmnProcessId } : { bpmnProcessId, tenantId: listed.tenantId }
}

/** The page and the counts of `args` on `engine`, read at `now` through `runtime`. */
async function readJobs(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  args: JobsFeedArgs,
  now: () => Date,
): Promise<JobListModel> {
  const scope = await scopeOf(engine, runtime, args)
  const segment = args.failedOnly === true ? "withoutRetries" : "all"
  const after = args.after === undefined ? {} : { after: PageCursor(args.after) }
  return JobList.read(engine.engineId, { scope, segment, ...after }, runtime, now)
}

/**
 * The first pages and their counts, kept 30 s per engine and arguments for every caller, until a
 * write tool answered on the cluster (`dropOnWrite`, as the jobs screen's first page goes).
 */
const jobsFloor = screenFloor<JobListModel>({ dropOnWrite: true })

/** The counts of `model` as the view shows them, a lower bound flagged where the cluster stopped. */
function countedOf(model: JobListModel): Counted {
  const { all, withoutRetries } = model.counts
  const total = JobList.totalOf(model)
  return {
    totalCount: total.count,
    allCount: all.count,
    failedCount: withoutRetries.count,
    ...(total.atLeast === true ? { totalCountAtLeast: true as const } : {}),
    ...(all.atLeast === true ? { allCountAtLeast: true as const } : {}),
    ...(withoutRetries.atLeast === true ? { failedCountAtLeast: true as const } : {}),
  }
}

/** A row as the view shows it: what a cluster's job names, the rest null, the names from `names`. */
function jobOf(job: JobSummary, instanceId: InstanceId, names: NamesByDefinition): Job {
  const { definition, elementId } = job
  const definitionId = definition?.id ?? null
  const key = definition?.bpmnProcessId ?? null
  return {
    id: job.id,
    processInstanceId: instanceId,
    processDefinitionKey: key,
    processDefinitionId: definitionId,
    processDefinitionName: definition?.name ?? processNameIn(names, definitionId, key),
    activityId: elementId ?? null,
    activityName: elementNameIn(names, definitionId, elementId),
    retries: job.retriesLeft,
    exceptionMessage: job.message ?? null,
    dueDate: null,
    suspended: null,
    priority: null,
    createTime: job.createdAt ?? null,
  }
}

/** The jobs of the cluster `engine` that `args` ask for, a first page read at `now`. */
export async function buildClusterJobsData(
  engine: ResolvedContractEngine,
  args: JobsFeedArgs,
  now: () => Date = () => new Date(),
): Promise<JobPanelData> {
  refuseUnanswerable(engine, args)
  const runtime = runtimeOf(engine)
  const read = () => readJobs(engine, runtime, args, now)
  const asked = {
    processDefinitionKey: args.processDefinitionKey,
    onlyTenant: tenantOf(args),
    failedOnly: args.failedOnly === true,
  }
  const model = args.after === undefined ? await jobsFloor(engine, asked, read) : await read()
  // Enrichment: an unread diagram leaves the names null, never the rows.
  const versions = model.rows.map(({ definition }) => definition?.id)
  const names = await namesOfVersions(engine, runtime, versions, { part: false })
  const onlyTenant = asked.onlyTenant
  return {
    ...countedOf(model),
    next: model.next ?? null,
    // Every job of a cluster runs in an instance (#841, decision 22): none is left out here.
    jobs: model.rows.flatMap((job) =>
      job.instanceId === undefined ? [] : [jobOf(job, job.instanceId, names)],
    ),
    filters: {
      processDefinitionKey: args.processDefinitionKey,
      ...(onlyTenant === undefined ? {} : { onlyTenant }),
      failedOnly: args.failedOnly,
    },
    fetchedAt: model.asOf.toISOString(),
    engineId: engine.engineId,
  }
}
