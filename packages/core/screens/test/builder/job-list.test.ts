import {
  BpmnProcessId,
  DefinitionId,
  PageCursor,
  RuntimeError,
  TenantId,
  type JobFilter,
  type PageRequest,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_JOB,
} from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import { JobList, type JobListReads } from "../../src/builder/index.js"
import { ScreenWorld } from "./support/world.js"

const PAYMENT = BpmnProcessId("pulse-order")

interface Counted {
  readonly reads: JobListReads
  readonly searches: (readonly [JobFilter, PageRequest])[]
  readonly counts: JobFilter[]
}

function counted(runtime: ProcessRuntime): Counted {
  const searches: (readonly [JobFilter, PageRequest])[] = []
  const counts: JobFilter[] = []
  return {
    searches,
    counts,
    reads: {
      searchJobs: (filter, page) => {
        searches.push([filter, page])
        return runtime.searchJobs(filter, page)
      },
      countJobs: (filter) => {
        counts.push(filter)
        return runtime.countJobs(filter)
      },
    },
  }
}

const withJobs = (patch: Partial<ProcessRuntime> = {}): ProcessRuntime =>
  new PatchedRuntime(new FakeEngine(FakeWorld.seedWithJobs().state), patch)

describe("the job list's reads", () => {
  test("read a page of 50 of every open job and both segments' counts, the time asked once first", async () => {
    const { reads, searches, counts } = counted(withJobs())
    const times: number[] = []

    await JobList.read("conformance", { scope: {}, segment: "all" }, reads, () => {
      times.push(searches.length + counts.length)
      return ScreenWorld.AS_OF
    })

    expect(times).toEqual([0])
    expect(searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(counts).toStrictEqual([{}, { withoutRetries: true }])
  })

  test("read the jobs without retries for their segment, and count both segments still", async () => {
    const { reads, searches, counts } = counted(withJobs())

    await JobList.read(
      "conformance",
      { scope: {}, segment: "withoutRetries" },
      reads,
      () => ScreenWorld.AS_OF,
    )

    expect(searches).toStrictEqual([[{ withoutRetries: true }, { limit: 50 }]])
    expect(counts).toStrictEqual([{}, { withoutRetries: true }])
  })

  test("read a later page after its cursor, and count both segments of it anew", async () => {
    const { reads, searches, counts } = counted(withJobs())
    const after = PageCursor("1")

    await JobList.read(
      "conformance",
      { scope: {}, segment: "all", after },
      reads,
      () => ScreenWorld.AS_OF,
    )

    expect(searches).toStrictEqual([[{}, { limit: 50, after }]])
    expect(counts).toStrictEqual([{}, { withoutRetries: true }])
  })

  test("read a process in a tenant, and a version, by the scope in every read", async () => {
    const { reads, searches, counts } = counted(withJobs())
    const inTenant = { bpmnProcessId: PAYMENT, tenantId: TenantId("eu") }
    const version = { definitionId: DefinitionId("pulse-order:1") }

    await JobList.read(
      "conformance",
      { scope: inTenant, segment: "withoutRetries" },
      reads,
      () => ScreenWorld.AS_OF,
    )
    await JobList.read(
      "conformance",
      { scope: version, segment: "all" },
      reads,
      () => ScreenWorld.AS_OF,
    )

    expect(searches).toStrictEqual([
      [{ ...inTenant, withoutRetries: true }, { limit: 50 }],
      [version, { limit: 50 }],
    ])
    expect(counts).toStrictEqual([
      inTenant,
      { ...inTenant, withoutRetries: true },
      version,
      { ...version, withoutRetries: true },
    ])
  })

  test("never hand the scope itself to a read, which a reader may change", async () => {
    const scope = { bpmnProcessId: PAYMENT }
    const { reads, searches, counts } = counted(withJobs())

    await JobList.read("conformance", { scope, segment: "all" }, reads, () => ScreenWorld.AS_OF)

    expect([searches[0]?.[0], ...counts].every((filter) => filter !== scope)).toBe(true)
    expect(scope).toStrictEqual({ bpmnProcessId: PAYMENT })
  })

  test("fail where the page or a count fails, as thrown", async () => {
    const refused = new RuntimeError("unreachable", "the engine is down")
    const page = withJobs({ searchJobs: () => Promise.reject(refused) })
    const count = withJobs({ countJobs: () => Promise.reject(refused) })

    for (const runtime of [page, count]) {
      await expect(
        JobList.read(
          "conformance",
          { scope: {}, segment: "all" },
          runtime,
          () => ScreenWorld.AS_OF,
        ),
      ).rejects.toBe(refused)
    }
  })
})

describe("the job list's model", () => {
  test("lists every open job, those without retries first, with both segments' exact counts", async () => {
    const model = await JobList.read(
      "conformance",
      { scope: {}, segment: "all" },
      withJobs(),
      () => ScreenWorld.AS_OF,
    )

    expect(model).toMatchObject({
      engine: "conformance",
      asOf: ScreenWorld.AS_OF,
      scope: {},
      segment: "all",
      next: undefined,
      part: false,
      counts: { all: { count: 3 }, withoutRetries: { count: 2 } },
    })
    expect(model.rows.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0, WORLD_JOB.retriesLeft])
    expect(model.rows.map(({ elementId }) => elementId)).toEqual([
      "Activity_ChargePayment",
      "Activity_RenderLabel",
      WORLD_JOB.elementId,
    ])
    expect(JobList.totalOf(model)).toStrictEqual({ count: 3 })
  })

  test("lists the jobs without retries alone in their segment, its total theirs", async () => {
    const model = await JobList.read(
      "conformance",
      { scope: {}, segment: "withoutRetries" },
      withJobs(),
      () => ScreenWorld.AS_OF,
    )

    expect(model.rows.every(({ retriesLeft }) => retriesLeft === 0)).toBe(true)
    expect(model.rows).toHaveLength(2)
    expect(JobList.totalOf(model)).toStrictEqual({ count: 2 })
  })

  test("keep a count the engine stopped at as a lower bound, the page's cursor and its part", async () => {
    const next = PageCursor("50")
    const runtime = withJobs({
      searchJobs: (filter, page) =>
        withJobs()
          .searchJobs(filter, page)
          .then((found) => ({ ...found, next, part: true as const })),
      countJobs: (filter) =>
        Promise.resolve(
          filter.withoutRetries === true ? { count: 12 } : { count: 10_000, atLeast: true },
        ),
    })

    const model = await JobList.read(
      "conformance",
      { scope: {}, segment: "all" },
      runtime,
      () => ScreenWorld.AS_OF,
    )

    expect(model).toMatchObject({
      next,
      part: true,
      counts: { all: { count: 10_000, atLeast: true }, withoutRetries: { count: 12 } },
    })
    expect(JobList.totalOf(model)).toStrictEqual({ count: 10_000, atLeast: true })
    expect(JobList.totalOf({ ...model, segment: "withoutRetries" })).toStrictEqual({ count: 12 })
  })

  test("build a model from reads a surface holds already, a page and the counts", () => {
    const page = { items: [], next: PageCursor("7") }
    const counts = { all: { count: 0 }, withoutRetries: { count: 0 } }

    expect(
      JobList.of({
        engine: "conformance",
        asOf: ScreenWorld.AS_OF,
        scope: { bpmnProcessId: PAYMENT, tenantId: null },
        segment: "withoutRetries",
        page,
        counts,
      }),
    ).toStrictEqual({
      engine: "conformance",
      asOf: ScreenWorld.AS_OF,
      scope: { bpmnProcessId: PAYMENT, tenantId: null },
      segment: "withoutRetries",
      rows: [],
      next: PageCursor("7"),
      part: false,
      counts,
    })
  })

  test("count both segments of a scope alone through counts", async () => {
    const { reads, searches, counts } = counted(withJobs())

    expect(await JobList.counts(reads, { bpmnProcessId: PAYMENT })).toStrictEqual({
      all: { count: 1 },
      withoutRetries: { count: 1 },
    })
    expect(searches).toEqual([])
    expect(counts).toStrictEqual([
      { bpmnProcessId: PAYMENT },
      { bpmnProcessId: PAYMENT, withoutRetries: true },
    ])
  })
})
