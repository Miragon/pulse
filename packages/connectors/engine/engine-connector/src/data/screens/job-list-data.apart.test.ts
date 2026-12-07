/**
 * Where the model's job list (`engine_get_screen` `jobs`, #841 M6) and the cockpit's jobs view
 * (`engine_jobs_data`) part on Camunda 7, over a scripted job executor on the server's own SDK
 * wire. The view reads the job executor itself (`buildJobPanelData`), so its list of a key alone
 * holds the key's jobs in every tenant and those outside any instance, a timer start event's and a
 * signal start event's asynchronous one, and counts them by `/job/count`, exact past 5,000 message
 * jobs. The model's list of the process reads the tenant its key names, as its instance and
 * incident lists do, and the contract's process scope leaves out every job outside an instance
 * (decision 22 of #841), so such a job stands in the whole engine's list alone, and it walks the
 * process's message jobs to count those in an instance, a lower bound (`atLeast`) past 5,000. The
 * whole engine's lists are alike (`holdJobsBeside`). The recorded worlds hold no such job and no
 * process past 5,000 jobs, so the numbers test (job-list-data.numbers.test.ts) pairs each process's
 * view with the form's tenant.
 */

import type { JobListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { afterEach, describe, expect, it } from "vitest"
import type { z } from "zod"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import { holdJobsBeside, readJobsBeside } from "../../lib/core-adapter/job-lists.test-support.js"
import { createPlugin } from "../../plugin.js"
import { ENGINE_GET_SCREEN, ENGINE_JOBS_DATA } from "../../tool-names.js"
import { worldReply } from "../../tools/test-support/engine-world.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  type FakeEngine,
  type FakeReply,
  type RecordedRequest,
  startFakeEngine,
} from "../../tools/test-support/fake-engine.js"
import type { JobPanelData } from "../../view-models.js"
import type { ScreenFormData } from "../json-forms.js"

/** A job of the scripted executor: a message (an asynchronous continuation) or a timer. */
interface ScriptedJob {
  readonly id: string
  readonly kind: "message" | "timer"
  readonly processInstanceId?: string
  readonly processDefinitionId: string
  readonly tenantId?: string
  /** The activity of the job's definition, none for a signal start event's, which has none. */
  readonly activityId?: string
}

/**
 * Order's jobs, none with retries left, by id: in an instance, in tenant eu's, a signal start
 * event's asynchronous throw outside any instance, at its timer start event.
 */
const JOBS: readonly ScriptedJob[] = [
  {
    id: "job-1",
    kind: "message",
    processInstanceId: "pi-1",
    processDefinitionId: "order:1:d1",
    activityId: "charge",
  },
  {
    id: "job-eu",
    kind: "message",
    processInstanceId: "pi-eu",
    processDefinitionId: "order:3:d3",
    tenantId: "eu",
    activityId: "charge",
  },
  { id: "job-signal", kind: "message", processDefinitionId: "order:2:d2" },
  { id: "job-start", kind: "timer", processDefinitionId: "order:2:d2", activityId: "StartTimer" },
]

/** The most message jobs the contract walks to count a process's in instances (c7-core). */
const MOST_WALKED = 5_000

/** One message job more than that walk reads, each in an instance of order without a tenant. */
const MANY_JOBS: readonly ScriptedJob[] = Array.from({ length: MOST_WALKED + 1 }, (_, index) => ({
  id: `job-${String(index).padStart(5, "0")}`,
  kind: "message",
  processInstanceId: `pi-${index}`,
  processDefinitionId: "order:1:d1",
  activityId: "charge",
}))

/** The timer start event's job definition. */
const START_DEFINITION = { id: "jd-start", activityId: "StartTimer", jobType: "timer-start-event" }

type Params = Readonly<Record<string, unknown>>

/** Whether `value` is true as a query or a body spells it. */
const isTrue = (value: unknown) => value === true || value === "true"

/** The tenants a query (`eu,us`) or a body (`["eu"]`) names, if any. */
function tenantsOf(params: Params): readonly string[] | undefined {
  const named = params.tenantIdIn
  if (typeof named === "string") return named.split(",")
  return Array.isArray(named) ? named.filter((id) => typeof id === "string") : undefined
}

/** Each filter of a job query or count: true where it finds `job`, or where it is not given. */
const FILTERS: readonly ((job: ScriptedJob, params: Params) => boolean)[] = [
  (_job, params) =>
    params.processDefinitionKey === undefined || params.processDefinitionKey === "order",
  (job, params) =>
    params.processInstanceId === undefined || params.processInstanceId === job.processInstanceId,
  (job, params) => params.activityId === undefined || params.activityId === job.activityId,
  (job, params) => !isTrue(params.timers) || job.kind === "timer",
  (job, params) => !isTrue(params.messages) || job.kind === "message",
  (job, params) => !isTrue(params.withoutTenantId) || job.tenantId === undefined,
  (job, params) => tenantsOf(params)?.includes(job.tenantId ?? "") ?? true,
]

/** Whether `params`, a job query's or a count's, find `job` (each of them order's). */
const finds = (job: ScriptedJob, params: Params) => FILTERS.every((filter) => filter(job, params))

/** A job as `GET /job` and `POST /job` answer it: outside any instance, its instance null. */
const rowOf = (job: ScriptedJob) => ({
  id: job.id,
  processInstanceId: job.processInstanceId ?? null,
  processDefinitionId: job.processDefinitionId,
  processDefinitionKey: "order",
  tenantId: job.tenantId ?? null,
  failedActivityId: job.kind === "message" ? (job.activityId ?? null) : null,
  retries: 0,
  exceptionMessage: "refused",
  suspended: false,
  priority: 0,
})

/** The answers of an executor that holds `jobs`, a page by the query's window; the world's else. */
const replyOf =
  (jobs: readonly ScriptedJob[]) =>
  (request: RecordedRequest): FakeReply => {
    const { method, path, query } = request
    if (path === "/job/count")
      return { body: { count: jobs.filter((j) => finds(j, query)).length } }
    if (path === "/job") {
      const params = method === "POST" ? (request.body as Params) : query
      const first = Number(query.firstResult ?? 0)
      const found = jobs.filter((job) => finds(job, params))
      return { body: found.slice(first, first + Number(query.maxResults ?? 500)).map(rowOf) }
    }
    if (path === "/job-definition") {
      const starts = query.jobType === START_DEFINITION.jobType && query.tenantIdIn === undefined
      return { body: starts ? [START_DEFINITION] : [] }
    }
    return worldReply(request)
  }

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** The module on an engine of `jobs`: a tool's or a feed's payload, its arguments parsed. */
async function boot(jobs: readonly ScriptedJob[] = JOBS): Promise<ClusterRead> {
  const engine = await startFakeEngine({}, replyOf(jobs))
  engines.push(engine)
  const recording = recordingModuleServer()
  createPlugin({ engines: [{ id: "fake", baseUrl: engine.baseUrl }] }).register(recording.server)
  return async <Data>(tool: string, args: Record<string, unknown>) => {
    const registered = recording.tool(tool)
    const input = (registered.config.inputSchema as z.ZodObject).parse(args)
    return feedPayload<Data>(await registered.call(input))
  }
}

/** The view of order's jobs without retries, narrowed by `onlyTenant`, and the model's form. */
async function readOrder(read: ClusterRead, onlyTenant?: null) {
  const narrowed = onlyTenant === undefined ? {} : { onlyTenant }
  const scope = { processDefinitionKey: "order", failedOnly: true }
  const [view, form] = await Promise.all([
    read<JobPanelData>(ENGINE_JOBS_DATA, { ...scope, ...narrowed }),
    read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "jobs", ...scope }),
  ])
  return { view, form: form.data as JobListData }
}

describe("the model's job list beside the cockpit's jobs where Camunda 7 holds more", () => {
  it("a key alone: the view holds every tenant's jobs and those outside an instance, the form neither", async () => {
    const { view, form } = await readOrder(await boot())

    expect(view.jobs.map(({ id }) => id)).toEqual(["job-1", "job-eu", "job-signal", "job-start"])
    expect([view.allCount, view.failedCount]).toEqual([4, 4])
    expect(form.scope).toStrictEqual({ bpmnProcessId: "order", tenantId: null })
    expect(form.rows.map(({ id }) => id)).toEqual(["job-1"])
    expect(form.counts).toStrictEqual({ all: 1, withoutRetries: 1 })
  })

  it("narrowed to the form's tenant, the view still holds the signal and the timer start events' jobs", async () => {
    const { view, form } = await readOrder(await boot(), null)

    expect(view.jobs.map(({ id }) => id)).toEqual(["job-1", "job-signal", "job-start"])
    expect([view.allCount, view.failedCount]).toEqual([3, 3])
    expect(form.rows.map(({ id }) => id)).toEqual(["job-1"])
    expect(form.counts).toStrictEqual({ all: 1, withoutRetries: 1 })
  })

  it("past 5,000 message jobs the view counts exactly and the form says a lower bound, the rows alike", async () => {
    const { view, form } = await readOrder(await boot(MANY_JOBS), null)

    expect([view.allCount, view.failedCount]).toEqual([MOST_WALKED + 1, MOST_WALKED + 1])
    expect(view.allCountAtLeast ?? false).toBe(false)
    expect(form.counts).toStrictEqual({
      all: MOST_WALKED,
      withoutRetries: MOST_WALKED,
      atLeast: ["all", "withoutRetries"],
    })
    expect(form.rows.map(({ id }) => id)).toEqual(view.jobs.map(({ id }) => id))
    expect(form.rows).toHaveLength(50)
  })

  it("the whole engine's lists are alike, the jobs outside an instance and tenant eu's in both", async () => {
    const beside = await readJobsBeside(await boot(), { failedOnly: true })

    holdJobsBeside(beside)
    expect(beside.form.rows.map(({ id }) => id)).toEqual([
      "job-1",
      "job-eu",
      "job-signal",
      "job-start",
    ])
  })
})
