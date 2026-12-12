import {
  BpmnProcessId,
  type DefinitionSummary,
  type TaskCount,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ClusterStatus, type ClusterStatusReads } from "../../src/status/cluster-status.js"
import {
  type CountProcessTasks,
  type NamedProcess,
  StatusTasks,
} from "../../src/status/status-tasks.js"
import { incident, OPTIONS, processOf, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

function counter(answer: (filter: TaskFilter) => Promise<TaskCount>) {
  return vi.fn(answer)
}

function readsCounting(countTasks: ClusterStatusReads["countTasks"]): ClusterStatusReads {
  const runtime = worldRuntime()
  return {
    runtime,
    definitions: () => Promise.resolve([processOf("pulse-order", { running: 3 })]),
    scan: () => Promise.resolve({ items: [], truncated: false }),
    countJobs: () => Promise.resolve({ count: 0 }),
    countTasks,
  }
}

function statusOf(reads: ClusterStatusReads, keys: readonly string[] = []) {
  return ClusterStatus.read(reads, { keys, thresholds: THRESHOLDS }, OPTIONS)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's open user tasks in its status", () => {
  test("are one count of the whole cluster without keys, over the kit's world its two reviews", async () => {
    const runtime = worldRuntime()
    const count = counter((filter) => runtime.countOpenTasks(filter))

    const tasks = await StatusTasks.of([], count)

    expect(tasks).toStrictEqual({ open: 2 })
    expect(count.mock.calls).toEqual([[{}]])
  })

  test("are one count per named key, every tenant's, summed", async () => {
    const runtime = worldRuntime()
    const count = counter((filter) => runtime.countOpenTasks(filter))

    const tasks = await StatusTasks.of(["pulse-order", "pulse-dispatch", "pulse-order"], count)

    expect(tasks).toStrictEqual({ open: 4 })
    expect(count.mock.calls).toEqual([
      [{ bpmnProcessId: BpmnProcessId("pulse-order") }],
      [{ bpmnProcessId: BpmnProcessId("pulse-dispatch") }],
      [{ bpmnProcessId: BpmnProcessId("pulse-order") }],
    ])
  })

  test("sum to a lower bound where one count is one, and stay exact where none is", () => {
    expect(StatusTasks.sum([{ count: 3 }, { count: 10_000, atLeast: true }])).toStrictEqual({
      open: 10_003,
      openAtLeast: true,
    })
    expect(StatusTasks.sum([{ count: 3 }, { count: 4 }])).toStrictEqual({ open: 7 })
    expect(StatusTasks.sum([])).toStrictEqual({ open: 0 })
  })

  test("count the named keys once each, without blanks, beside the status", async () => {
    const count = counter(() => Promise.resolve({ count: 2 }))

    const status = await statusOf(readsCounting(count), ["pulse-order", " ", "pulse-order", "x"])

    expect(status.tasks).toStrictEqual({ open: 4 })
    expect(count.mock.calls).toEqual([
      [{ bpmnProcessId: BpmnProcessId("pulse-order") }],
      [{ bpmnProcessId: BpmnProcessId("x") }],
    ])
    expect(status.unread).not.toContain("tasks")
  })

  test("say a lower bound where the cluster stopped counting", async () => {
    const count = counter(() => Promise.resolve({ count: 10_000, atLeast: true }))

    const status = await statusOf(readsCounting(count))

    expect(status.tasks).toStrictEqual({ open: 10_000, openAtLeast: true })
  })

  test("are unknown where the count failed, the status judged as before", async () => {
    const status = await statusOf(readsCounting(() => Promise.reject(new Error("refused"))))

    expect(status.tasks).toBeNull()
    expect(status.status).toBe("ok")
    expect(status.unread).not.toContain("tasks")
  })
})

describe("a status of named processes whose surface counts each process", () => {
  const ORDER_ROWS = [processOf("pulse-order", { running: 3 })]

  function readsWith(countProcessTasks: CountProcessTasks): ClusterStatusReads {
    const reads = readsCounting(counter(() => Promise.reject(new Error("not asked"))))
    return {
      ...reads,
      definitions: () =>
        Promise.resolve([
          ...ORDER_ROWS,
          processOf("pulse-order", { running: 1, tenantId: "pulse-north" }),
          processOf("pulse-label", { running: 2 }),
        ]),
      countProcessTasks,
    }
  }

  test("counts each named key once over its rows of every tenant, summed", async () => {
    const count = vi.fn<CountProcessTasks>(() => Promise.resolve({ count: 2 }))
    const reads = readsWith(count)

    const status = await statusOf(reads, ["pulse-order", "pulse-nowhere", "pulse-order"])

    expect(status.tasks).toStrictEqual({ open: 4 })
    expect(status.unread).not.toContain("tasks")
    expect(count.mock.calls.map(([named]) => namedOf(named))).toEqual([
      ["pulse-order", ["pulse-order@none", "pulse-order@pulse-north"], false],
      ["pulse-nowhere", [], false],
    ])
    expect(reads.countTasks).not.toHaveBeenCalled()
  })

  test("tells each count whether the status scanned an open incident of its key, rows or none", async () => {
    const count = vi.fn<CountProcessTasks>(() => Promise.resolve({ count: 0 }))
    const reads: ClusterStatusReads = {
      ...readsWith(count),
      scan: (key) =>
        Promise.resolve({
          items: key === "pulse-order" ? [] : [incident(1, { process: "pulse-unlisted" })],
          truncated: false,
        }),
    }

    const status = await statusOf(reads, ["pulse-order", "pulse-unlisted"])

    expect(status.tasks).toStrictEqual({ open: 0 })
    expect(count.mock.calls.map(([named]) => namedOf(named))).toEqual([
      ["pulse-order", ["pulse-order@none", "pulse-order@pulse-north"], false],
      ["pulse-unlisted", [], true],
    ])
  })

  test("are unknown, named in unread once, where a key's count is", async () => {
    const label: TaskCount = { count: 10_000, atLeast: true }
    const reads = readsWith(({ key }) => Promise.resolve(key === "pulse-label" ? label : null))

    const status = await statusOf(reads, ["pulse-order", "pulse-label"])

    expect(status.tasks).toBeNull()
    expect(status.status).toBe("ok")
    expect(status.unread.filter((path) => path === "tasks")).toEqual(["tasks"])
    expect(status.unread[0]).toBe("tasks")
  })

  test("are unknown but not unread where a key's count failed", async () => {
    const reads = readsWith(() => Promise.reject(new Error("refused")))

    const status = await statusOf(reads, ["pulse-order"])

    expect(status.tasks).toBeNull()
    expect(status.unread).not.toContain("tasks")
  })

  test("leave the whole cluster to its one count", async () => {
    const count = vi.fn<CountProcessTasks>(() => Promise.resolve(null))
    const reads = { ...readsWith(count), countTasks: counter(() => Promise.resolve({ count: 5 })) }

    const status = await statusOf(reads)

    expect(status.tasks).toStrictEqual({ open: 5 })
    expect(count).not.toHaveBeenCalled()
  })
})

function rowOf({ latest }: DefinitionSummary): string {
  return `${latest.bpmnProcessId}@${latest.tenantId ?? "none"}`
}

function namedOf({ key, rows, incidents }: NamedProcess) {
  return [key, rows.map(rowOf), incidents]
}
