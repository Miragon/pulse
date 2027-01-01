import { describe, expect, test } from "vitest"
import {
  BpmnProcessId,
  ElementId,
  JobId,
  PageCursor,
  type JobFilter,
  type JobSummary,
  type Page,
} from "../src/index.js"
import {
  CASE,
  ConformanceKit,
  JOB_CASE,
  TENANT_CASE,
  WORLD_ELEMENT,
  WORLD_JOB,
  WORLD_PROCESS,
} from "../src/testing/index.js"
import { LawHarnesses, type WorldSabotage } from "./support/law-harnesses.js"
import { without } from "./support/window-filters.js"

const RENDER = ElementId(WORLD_ELEMENT.renderLabel)
const INVOICE = BpmnProcessId(WORLD_JOB.process)
const EVERY_JOB = { limit: 1000 }
const EVERY_COUNT = [
  CASE.jobsCounted,
  TENANT_CASE.tenantJobs,
  JOB_CASE.jobRetriesLeft,
  JOB_CASE.jobsEnded,
]

function searchThrough(rewrite: (filter: JobFilter) => JobFilter): WorldSabotage {
  return (runtime) => ({
    searchJobs: (filter, page) => runtime.searchJobs(rewrite(filter), page),
  })
}

function countThrough(rewrite: (filter: JobFilter) => JobFilter): WorldSabotage {
  return (runtime) => ({ countJobs: (filter) => runtime.countJobs(rewrite(filter)) })
}

function dropping(field: keyof JobFilter): (filter: JobFilter) => JobFilter {
  return (filter) => without(filter, [field])
}

function listedThrough(rewrite: (page: Page<JobSummary>) => Page<JobSummary>): WorldSabotage {
  return (runtime) => ({
    searchJobs: async (filter, page) => rewrite(await runtime.searchJobs(filter, page)),
  })
}

function eachJob(rewrite: (job: JobSummary) => JobSummary): WorldSabotage {
  return listedThrough((found) => ({ ...found, items: found.items.map(rewrite) }))
}

function engineWide(filter: JobFilter, ...fields: (keyof JobFilter)[]): boolean {
  return Object.keys(filter).every((field) => fields.includes(field as keyof JobFilter))
}

function pagedInOrder(compare: (left: JobSummary, right: JobSummary) => number): WorldSabotage {
  return (runtime) => ({
    searchJobs: async (filter, page) => {
      const every = (await runtime.searchJobs(filter, EVERY_JOB)).items.toSorted(compare)
      const start = page.after === undefined ? 0 : Number(page.after)
      const end = start + page.limit
      const next = end < every.length ? { next: PageCursor(String(end)) } : {}
      return { items: every.slice(start, end), ...next }
    },
  })
}

const SABOTAGES: readonly (readonly [string, WorldSabotage, readonly string[]])[] = [
  [
    "the job search ignores whether a job is without retries",
    searchThrough(dropping("withoutRetries")),
    [JOB_CASE.jobRetriesLeft],
  ],
  [
    "the job count ignores whether a job is without retries",
    countThrough(dropping("withoutRetries")),
    [JOB_CASE.jobRetriesLeft],
  ],
  [
    "the engine-wide job count ignores whether a job is without retries",
    (runtime) => ({
      countJobs: (filter) => runtime.countJobs(engineWide(filter, "withoutRetries") ? {} : filter),
    }),
    [JOB_CASE.jobRetriesLeft],
  ],
  [
    "the engine-wide count of every job counts the jobs of ended instances",
    (runtime) => ({
      countJobs: async (filter) => {
        const counted = await runtime.countJobs(filter)
        if (!engineWide(filter)) return counted
        const ended = await runtime.countInstances({ bpmnProcessId: INVOICE, lifecycle: "ended" })
        return { count: counted.count + ended.count }
      },
    }),
    [JOB_CASE.jobsEnded],
  ],
  [
    "the job search ignores the element",
    searchThrough(dropping("elementId")),
    [CASE.jobsWithoutRetries, CASE.jobsCounted, JOB_CASE.jobRetriesLeft],
  ],
  [
    "the job count ignores the element",
    countThrough(dropping("elementId")),
    [CASE.jobsCounted, JOB_CASE.jobRetriesLeft],
  ],
  [
    "the job search ignores the instance",
    searchThrough(dropping("instanceId")),
    [
      CASE.jobsWithoutRetries,
      CASE.jobsCounted,
      TENANT_CASE.tenantJobs,
      JOB_CASE.jobRetriesLeft,
      JOB_CASE.jobsEnded,
      CASE.detailWaitNamesItsJob,
    ],
  ],
  [
    "the job search ignores the tenant",
    searchThrough(dropping("tenantId")),
    [TENANT_CASE.tenantJobs],
  ],
  [
    "the job count ignores the tenant",
    countThrough(dropping("tenantId")),
    [TENANT_CASE.tenantJobs],
  ],
  [
    "a job search of no tenant reads every tenant",
    searchThrough((filter) => (filter.tenantId === null ? without(filter, ["tenantId"]) : filter)),
    [TENANT_CASE.tenantJobs],
  ],
  [
    "the search lists the job of a canceled instance that ran out of retries",
    (runtime, { jobWorld }) => ({
      searchJobs: async (filter, page) => {
        const found = await runtime.searchJobs(filter, page)
        const canceled = jobWorld.instanceIds["JOB-CANCELED"]
        if (filter.instanceId !== canceled) return found
        const job = { id: JobId("job-of-the-canceled"), instanceId: canceled, retriesLeft: 0 }
        return { ...found, items: [...found.items, job] }
      },
    }),
    [JOB_CASE.jobsEnded],
  ],
  [
    "the count counts a completed job",
    (runtime, { jobWorld }) => ({
      countJobs: async (filter) => {
        const counted = await runtime.countJobs(filter)
        const completed = jobWorld.instanceIds["JOB-COMPLETED"]
        return filter.instanceId === completed ? { count: counted.count + 1 } : counted
      },
    }),
    [JOB_CASE.jobsEnded],
  ],
  [
    "the job of a called instance is given to the call activity",
    (runtime, worlds) =>
      eachJob((job) =>
        job.elementId !== RENDER || job.definition?.tenantId !== null
          ? job
          : {
              ...job,
              instanceId: worlds.world.instanceIds["DSP-3001"],
              elementId: ElementId(WORLD_ELEMENT.printShippingLabel),
              definition: {
                ...job.definition,
                id: worlds.world.definitionIds["dispatch@1"],
                bpmnProcessId: BpmnProcessId(WORLD_PROCESS.dispatch),
              },
            },
      )(runtime, worlds),
    [
      CASE.jobsWithoutRetries,
      CASE.jobsNameTheirPlace,
      TENANT_CASE.tenantJobs,
      CASE.detailWaitNamesItsJob,
    ],
  ],
  [
    "a job without retries names no element",
    eachJob((job) => (job.retriesLeft === 0 ? without(job, ["elementId"]) : job)),
    [CASE.jobsNameTheirPlace],
  ],
  [
    "a job names the latest version of its process",
    (runtime, worlds) =>
      eachJob((job) =>
        job.definition?.id === worlds.world.definitionIds["order@1"]
          ? { ...job, definition: { ...job.definition, id: worlds.world.definitionIds["order@2"] } }
          : job,
      )(runtime, worlds),
    [CASE.jobsNameTheirPlace],
  ],
  [
    "a count counts one past the search",
    (runtime) => ({
      countJobs: async (filter) => ({ count: (await runtime.countJobs(filter)).count + 1 }),
    }),
    EVERY_COUNT,
  ],
  [
    "an exact count calls itself a lower bound",
    (runtime) => ({
      countJobs: async (filter) => ({ ...(await runtime.countJobs(filter)), atLeast: true }),
    }),
    EVERY_COUNT,
  ],
  [
    "a page of more than one job comes in reverse",
    listedThrough((found) => ({ ...found, items: found.items.toReversed() })),
    [CASE.jobsCounted, JOB_CASE.jobRetriesLeft],
  ],
  [
    "jobs of equal retries come by id, the highest first",
    pagedInOrder(
      ({ retriesLeft, id }, right) => retriesLeft - right.retriesLeft || (id < right.id ? 1 : -1),
    ),
    [CASE.jobsCounted],
  ],
  [
    "a page that has a next one holds one job fewer than its limit",
    listedThrough((found) =>
      found.next === undefined ? found : { ...found, items: found.items.slice(1) },
    ),
    [CASE.jobsCounted],
  ],
  [
    "the job search ignores the cursor",
    (runtime) => ({
      searchJobs: (filter, page) => runtime.searchJobs(filter, { limit: page.limit }),
    }),
    [CASE.jobsCounted],
  ],
]

describe("the job laws", () => {
  test("hold on the fake over the read world, its tenants and the job world", async () => {
    expect(await LawHarnesses.failingLaws()).toEqual([])
  })

  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await LawHarnesses.failingLaws(sabotage)).toEqual([...expected].sort())
  })

  test("name the job world's process apart from the read world's and register as their own set", () => {
    expect(Object.values(WORLD_PROCESS)).not.toContain(WORLD_JOB.process)
    expect(ConformanceKit.jobLaws().map(({ name }) => name)).toEqual(Object.values(JOB_CASE))
    const registered: string[] = []
    new ConformanceKit((name) => registered.push(name)).registerJobLaws(() =>
      Promise.reject(new Error("not run")),
    )
    expect(registered).toEqual(Object.values(JOB_CASE).map((name) => `conformance: ${name}`))
  })
})
