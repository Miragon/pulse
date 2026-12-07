import { BpmnProcessId, type TaskCount, type TaskFilter } from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ClusterStatus, type ClusterStatusReads } from "../../src/status/cluster-status.js"
import { StatusTasks } from "../../src/status/status-tasks.js"
import { OPTIONS, processOf, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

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
