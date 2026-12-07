/**
 * The cockpit's jobs of a Camunda 8 cluster (slice J4 of #841): the jobs' feed and
 * `engine_open_cockpit`'s jobs over the engine contract's runtime of a cluster (the kit's fake
 * world, patched per case), mapped from the shared screens' job list (`JobList`): a page of the
 * listed segment, those without retries first, with the count of every open job and of those
 * without retries in either segment, as the contract counts them; a count the cluster stopped at a
 * lower bound; a cluster's due date, suspension and priority null, never a guess; names from the
 * diagram an enrichment; a key's jobs in every tenant or the one the view names. What it refuses,
 * its floor and its cursor, cluster-jobs.refusals.test.ts holds.
 */

import { describe, expect, it } from "vitest"
import {
  BpmnProcessId,
  type JobFilter,
  type PageRequest,
  type ProcessRuntime,
  RuntimeError,
  TenantId,
} from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import { ENGINE_JOBS_DATA, ENGINE_OPEN_COCKPIT } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { JobPanelData } from "../../view-models.js"

/** The kit's read world beside its job world: a job failed with retries left among its jobs. */
const withJobs = (patch: Partial<ProcessRuntime> = {}) =>
  new PatchedRuntime(new FakeEngine(FakeWorld.seedWithJobs().state), patch)

/** The kit's tenant world, whose label jobs fail in each tenant. */
const withTenants = () => new FakeEngine(FakeWorld.seedWithTenants().state)

const jobsOf = async (runtime: () => ProcessRuntime, args: Record<string, unknown> = {}) =>
  (await clusterServer(runtime).call(ENGINE_JOBS_DATA, args)) as unknown as JobPanelData

describe("the jobs of a Camunda 8 cluster", () => {
  it("lists every open job, those without retries first, and counts both segments as the contract does", async () => {
    const runtime = withJobs()
    const [data, all, withoutRetries, page] = await Promise.all([
      jobsOf(() => withJobs()),
      runtime.countJobs({}),
      runtime.countJobs({ withoutRetries: true }),
      runtime.searchJobs({}, { limit: 50 }),
    ])
    expect(data).toMatchObject({
      totalCount: all.count,
      allCount: all.count,
      failedCount: withoutRetries.count,
      next: null,
      filters: {},
      engineId: "c8",
    })
    expect(all.count).toBeGreaterThan(withoutRetries.count)
    expect(data).not.toHaveProperty("totalCountAtLeast")
    expect(data).not.toHaveProperty("allCountAtLeast")
    expect(data).not.toHaveProperty("failedCountAtLeast")
    expect(data.jobs.map(({ id }) => id)).toEqual(page.items.map(({ id }) => id))
    expect(data.jobs.map(({ retries }) => retries)).toEqual(
      page.items.map(({ retriesLeft }) => retriesLeft),
    )
    // Each row names its instance, its version and its element as the contract's job does.
    for (const [row, job] of data.jobs.map((row, at) => [row, page.items[at]] as const)) {
      expect(row).toMatchObject({
        processInstanceId: job?.instanceId,
        processDefinitionKey: job?.definition?.bpmnProcessId,
        processDefinitionId: job?.definition?.id,
        activityId: job?.elementId,
        exceptionMessage: job?.message ?? null,
        createTime: job?.createdAt ?? null,
      })
    }
  })

  it("names no due date, suspension or priority of a cluster's job: null, never a guess", async () => {
    const data = await jobsOf(() => withJobs())
    expect(data.jobs.length).toBeGreaterThan(0)
    for (const job of data.jobs) {
      expect(job).toMatchObject({ dueDate: null, suspended: null, priority: null })
    }
  })

  it("lists the jobs without retries alone with failedOnly, its total theirs, both segments counted", async () => {
    const runtime = withJobs()
    const [data, all, withoutRetries] = await Promise.all([
      jobsOf(() => withJobs(), { failedOnly: true }),
      runtime.countJobs({}),
      runtime.countJobs({ withoutRetries: true }),
    ])
    expect(data).toMatchObject({
      totalCount: withoutRetries.count,
      allCount: all.count,
      failedCount: withoutRetries.count,
      filters: { failedOnly: true },
    })
    expect(data.jobs).toHaveLength(withoutRetries.count)
    expect(data.jobs.every(({ retries }) => retries === 0)).toBe(true)
  })

  it("names each job's element and process from its version's diagram", async () => {
    const data = await jobsOf(() => withJobs())
    const charge = data.jobs.find(({ activityId }) => activityId === "Activity_ChargePayment")
    expect(charge?.activityName).toEqual(expect.any(String))
    expect(charge?.processDefinitionName).toEqual(expect.any(String))
  })

  it("leaves the names null where a diagram is unread, its rows and counts standing", async () => {
    const unread = new RuntimeError("unreachable", "the diagram read failed")
    const data = await jobsOf(() => withJobs({ getDiagramXml: () => Promise.reject(unread) }))
    expect(data.jobs.length).toBeGreaterThan(0)
    expect(data.jobs.every(({ activityName }) => activityName === null)).toBe(true)
    expect(data.allCount).toBe(data.jobs.length)
  })

  it("fails where the page or a count fails, never a list of zeros", async () => {
    const down = new RuntimeError("unreachable", "the cluster is down")
    for (const patch of [
      { searchJobs: () => Promise.reject(down) },
      { countJobs: () => Promise.reject(down) },
    ]) {
      const answer = await clusterServer(() => withJobs(patch)).result(ENGINE_JOBS_DATA)
      expect(answer.isError).toBe(true)
      expect(answer.content[0]?.text).toMatch(/^\[unreachable\] the cluster is down/)
    }
  })

  it("says each count the cluster stopped at as a lower bound, beside it", async () => {
    const data = await jobsOf(() =>
      withJobs({
        countJobs: (filter) =>
          Promise.resolve(
            filter.withoutRetries === true ? { count: 2 } : { count: 10_000, atLeast: true },
          ),
      }),
    )
    expect(data).toMatchObject({
      totalCount: 10_000,
      totalCountAtLeast: true,
      allCount: 10_000,
      allCountAtLeast: true,
      failedCount: 2,
    })
    expect(data).not.toHaveProperty("failedCountAtLeast")
    // Without retries listed, its total is theirs: a lower bound where their count is one.
    const failed = await jobsOf(
      () =>
        withJobs({
          countJobs: (filter) =>
            Promise.resolve(
              filter.withoutRetries === true ? { count: 10_000, atLeast: true } : { count: 12_000 },
            ),
        }),
      { failedOnly: true },
    )
    expect(failed).toMatchObject({
      totalCount: 10_000,
      totalCountAtLeast: true,
      allCount: 12_000,
      failedCountAtLeast: true,
    })
    expect(failed).not.toHaveProperty("allCountAtLeast")
  })

  it("tells the model a lower bound as one when the cockpit opens on the jobs", async () => {
    const server = clusterServer(() =>
      withJobs({ countJobs: () => Promise.resolve({ count: 10_000, atLeast: true }) }),
    )
    const facts = await server.facts(ENGINE_OPEN_COCKPIT, { view: "jobs", failedOnly: true })
    expect(facts).toMatchObject({
      view: "jobs",
      failedOnly: true,
      totalCount: 10_000,
      totalCountAtLeast: true,
      allCountAtLeast: true,
      failedCountAtLeast: true,
    })
  })
})

describe("a key's jobs on a Camunda 8 cluster", () => {
  const LABEL = BpmnProcessId("pulse-label")
  const NORTH = TenantId(WORLD_TENANT.north)

  /** The tenant world, and the filters its job reads were asked by. */
  function recorded() {
    const filters: JobFilter[] = []
    const engine = withTenants()
    const runtime = new PatchedRuntime(engine, {
      searchJobs: (filter: JobFilter, page: PageRequest) => {
        filters.push(filter)
        return engine.searchJobs(filter, page)
      },
      countJobs: (filter: JobFilter) => {
        filters.push(filter)
        return engine.countJobs(filter)
      },
    })
    return { filters, runtime: () => runtime }
  }

  it("spans every tenant of its key where the view names none, as Camunda 7's do", async () => {
    const { filters, runtime } = recorded()
    const engine = withTenants()
    const [data, every, inNorth] = await Promise.all([
      jobsOf(runtime, { processDefinitionKey: LABEL }),
      engine.countJobs({ bpmnProcessId: LABEL }),
      engine.countJobs({ bpmnProcessId: LABEL, tenantId: NORTH }),
    ])
    expect(filters).toContainEqual({ bpmnProcessId: LABEL })
    expect(filters.every((filter) => !("tenantId" in filter))).toBe(true)
    expect(data.allCount).toBe(every.count)
    expect(every.count).toBeGreaterThan(inNorth.count)
    expect(data.filters).toEqual({ processDefinitionKey: LABEL })
  })

  it("narrows to the tenant the view names, and to none with null", async () => {
    const north = recorded()
    const engine = withTenants()
    const [data, inNorth] = await Promise.all([
      jobsOf(north.runtime, { processDefinitionKey: LABEL, onlyTenant: NORTH }),
      engine.countJobs({ bpmnProcessId: LABEL, tenantId: NORTH }),
    ])
    expect(north.filters.length).toBeGreaterThan(0)
    expect(north.filters.every((filter) => filter.tenantId === NORTH)).toBe(true)
    expect(data).toMatchObject({
      allCount: inNorth.count,
      filters: { processDefinitionKey: LABEL, onlyTenant: NORTH },
    })
    const none = recorded()
    const inNone = await jobsOf(none.runtime, { processDefinitionKey: LABEL, onlyTenant: null })
    expect(none.filters.every((filter) => filter.tenantId === null)).toBe(true)
    expect(inNone.filters).toEqual({ processDefinitionKey: LABEL, onlyTenant: null })
  })

  it("refuses a key the cluster has no version of, never a list of zeros", async () => {
    const answer = await clusterServer(() => withTenants()).result(ENGINE_JOBS_DATA, {
      processDefinitionKey: "no-such-process",
    })
    expect(answer.isError).toBe(true)
    expect(answer.content[0]?.text).toBe(
      '[UNKNOWN_PROCESS] Process "no-such-process" has no version on engine "c8".',
    )
  })
})
