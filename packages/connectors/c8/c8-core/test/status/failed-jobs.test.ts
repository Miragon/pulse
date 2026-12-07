import { BpmnProcessId, type JobCount, type JobFilter, TenantId } from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ClusterStatus } from "../../src/status/cluster-status.js"
import { FailedJobs } from "../../src/status/failed-jobs.js"
import { incident, OPTIONS, processOf, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

function counter(answer: (filter: JobFilter) => Promise<JobCount>) {
  return vi.fn(answer)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's jobs without retries per process", () => {
  test("count a process with an instance with incident, in its tenant, and give 0 unread to one whose statistics show none", async () => {
    const count = counter(() => Promise.resolve({ count: 3 }))

    const counts = await FailedJobs.of(
      [
        processOf("pulse-order", { running: 2, incidents: 1 }),
        processOf("pulse-quiet", { running: 5 }),
        processOf("pulse-label", { running: 1, incidents: 1, tenantId: "tenant-a" }),
      ],
      count,
    )

    expect(counts).toEqual([{ count: 3 }, { count: 0 }, { count: 3 }])
    expect(count.mock.calls).toEqual([
      [{ bpmnProcessId: BpmnProcessId("pulse-order"), tenantId: null, withoutRetries: true }],
      [
        {
          bpmnProcessId: BpmnProcessId("pulse-label"),
          tenantId: TenantId("tenant-a"),
          withoutRetries: true,
        },
      ],
    ])
  })

  test("count a process whose row holds an open incident its statistics do not show, as a scan raises it", async () => {
    const count = counter(() => Promise.resolve({ count: 1 }))
    const raised = { ...processOf("pulse-order"), incidents: 1, incidentsAtLeast: true as const }
    const lagging = { ...processOf("pulse-label", { incidents: 1 }), incidents: 0 }

    const counts = await FailedJobs.of([raised, lagging, processOf("pulse-quiet")], count)

    expect(counts).toEqual([{ count: 1 }, { count: 1 }, { count: 0 }])
    expect(count.mock.calls.map(([filter]) => filter.bpmnProcessId)).toEqual([
      "pulse-order",
      "pulse-label",
    ])
  })

  test("keep a count the cluster stopped at a lower bound, and its sum one", async () => {
    const counts = await FailedJobs.of(
      [
        processOf("pulse-order", { incidents: 10_000, incidentsAtLeast: true }),
        processOf("pulse-label", { incidents: 2 }),
      ],
      (filter) =>
        Promise.resolve(
          filter.bpmnProcessId === "pulse-order" ? { count: 10_000, atLeast: true } : { count: 2 },
        ),
    )

    expect(counts).toEqual([{ count: 10_000, atLeast: true }, { count: 2 }])
    expect(FailedJobs.sum(counts)).toEqual({ count: 10_002, atLeast: true })
    expect(FailedJobs.sum([{ count: 1 }, { count: 0 }])).toEqual({ count: 1 })
    expect(FailedJobs.sum([])).toEqual({ count: 0 })
  })

  test("read eight at once at most", async () => {
    let reading = 0
    let most = 0
    const processes = Array.from({ length: 20 }, (_, n) =>
      processOf(`process-${String(n)}`, { incidents: 1 }),
    )

    const counts = await FailedJobs.of(processes, async () => {
      reading += 1
      most = Math.max(most, reading)
      await Promise.resolve()
      reading -= 1
      return { count: 1 }
    })

    expect(counts).toHaveLength(20)
    expect(most).toBe(8)
  })

  test("fail where a count fails", async () => {
    await expect(
      FailedJobs.of([processOf("pulse-order", { incidents: 1 })], () =>
        Promise.reject(new Error("refused")),
      ),
    ).rejects.toThrow("refused")
  })
})

describe("a cluster's status beside its jobs without retries", () => {
  test("counts each process's jobs without retries over the kit's world, a caller of a failed instance none of its own", async () => {
    const runtime = worldRuntime()
    const countJobs = counter((filter) => runtime.countJobs(filter))

    const status = await ClusterStatus.read(
      {
        runtime,
        definitions: () => runtime.listDefinitions(),
        scan: () => Promise.resolve({ items: [incident(1)], truncated: false }),
        countJobs,
        countTasks: (filter) => runtime.countOpenTasks(filter),
      },
      { keys: [], thresholds: THRESHOLDS },
      OPTIONS,
    )

    expect(status.definitions.map(({ key, failedJobs }) => [key, failedJobs])).toEqual([
      ["pulse-order", 1],
      ["pulse-label", 1],
      ["pulse-dispatch", 0],
    ])
    expect(countJobs.mock.calls.map(([filter]) => filter.bpmnProcessId)).toEqual([
      "pulse-order",
      "pulse-label",
      "pulse-dispatch",
    ])
    expect(status.unread).not.toContain("definitions.failedJobs")
  })

  test("counts a process the scan holds an incident of while its statistics show none yet", async () => {
    const world = worldRuntime()
    const runtime = worldRuntime({
      listDefinitions: () =>
        world
          .listDefinitions()
          .then((all) =>
            all.map((process) =>
              process.latest.bpmnProcessId === "pulse-order"
                ? { ...process, withIncident: 0, incidents: 0 }
                : process,
            ),
          ),
    })
    const countJobs = counter((filter) => world.countJobs(filter))

    const status = await ClusterStatus.read(
      {
        runtime,
        definitions: () => runtime.listDefinitions(),
        scan: () => Promise.resolve({ items: [incident(1)], truncated: false }),
        countJobs,
        countTasks: (filter) => runtime.countOpenTasks(filter),
      },
      { keys: [], thresholds: THRESHOLDS },
      OPTIONS,
    )

    expect(
      status.definitions.map(({ key, incidents, failedJobs }) => [key, incidents, failedJobs]),
    ).toEqual([
      ["pulse-order", 1, 1],
      ["pulse-label", 1, 1],
      ["pulse-dispatch", 0, 0],
    ])
    expect(status.definitions[0]).toMatchObject({ incidentsAtLeast: true })
    expect(countJobs.mock.calls.map(([filter]) => filter.bpmnProcessId)).toContain("pulse-order")
  })

  test("counts the jobs of the rows a surface shows alone, every later row's unknown", async () => {
    const runtime = worldRuntime()
    const countJobs = counter((filter) => runtime.countJobs(filter))

    const status = await ClusterStatus.read(
      {
        runtime,
        definitions: () => runtime.listDefinitions(),
        scan: () => Promise.resolve({ items: [], truncated: false }),
        countJobs,
        countTasks: (filter) => runtime.countOpenTasks(filter),
      },
      { keys: [], thresholds: THRESHOLDS, shownRows: 2 },
      OPTIONS,
    )

    expect(status.definitions.map(({ key, failedJobs }) => [key, failedJobs])).toEqual([
      ["pulse-order", 1],
      ["pulse-label", 1],
      ["pulse-dispatch", null],
    ])
    expect(countJobs.mock.calls.map(([filter]) => filter.bpmnProcessId)).toEqual([
      "pulse-order",
      "pulse-label",
    ])
  })

  test("leaves every process's jobs without retries unknown where a count failed, never 0", async () => {
    const runtime = worldRuntime()

    const status = await ClusterStatus.read(
      {
        runtime,
        definitions: () => runtime.listDefinitions(),
        scan: () => Promise.resolve({ items: [], truncated: false }),
        countJobs: () => Promise.reject(new Error("refused")),
        countTasks: (filter) => runtime.countOpenTasks(filter),
      },
      { keys: [], thresholds: THRESHOLDS },
      OPTIONS,
    )

    expect(status.definitions.map(({ failedJobs }) => failedJobs)).toEqual([null, null, null])
    expect(status.status).toBe("warning")
  })
})
