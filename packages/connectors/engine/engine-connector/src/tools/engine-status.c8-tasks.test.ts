/**
 * `engine_status` on a Camunda 8 cluster counts its open user tasks where Camunda 7's counts them
 * (#841, slice U4), over the kit's world: one count of the contract's open user tasks of the whole
 * cluster, or each named key's as `engine_process_stats` counts it (#941 call 2, its guard in
 * engine-status.c8-tasks-guard.test.ts), summed (c8-core's `StatusTasks`), a lower bound where the
 * cluster stopped counting one (`tasks.openAtLeast`); each count on its floor of 30 s per engine
 * for every caller (data/contract/task-counts.ts); an enrichment, so a failed count leaves `tasks`
 * null beside the status as read and is kept for no one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RuntimeError, type TaskCount, type TaskFilter } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../data/cluster-incidents.test-support.js"
import { ENGINE_STATUS } from "../tool-names.js"
import { clusterServer } from "./test-support/cluster-server.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

/** The server over the kit's world, each task count's filter in `counted`, `answer` its count. */
function counting(answer?: (filter: TaskFilter) => Promise<TaskCount>) {
  const counted: TaskFilter[] = []
  const server = clusterServer(() =>
    worldRuntime({
      countOpenTasks: (filter) => {
        counted.push(filter)
        return answer?.(filter) ?? worldRuntime().countOpenTasks(filter)
      },
    }),
  )
  return { counted, server }
}

describe("engine_status counts a cluster's open user tasks", () => {
  it("of the whole cluster in one count, kept 30 s for every caller", async () => {
    const { counted, server } = counting()

    // ORD-1001's and ORD-2001's reviews.
    expect((await server.call(ENGINE_STATUS)).tasks).toStrictEqual({ open: 2 })
    vi.setSystemTime(new Date("2026-11-30T12:00:20Z"))
    expect((await server.call(ENGINE_STATUS)).tasks).toStrictEqual({ open: 2 })
    expect(counted).toEqual([{}])

    vi.setSystemTime(new Date("2026-11-30T12:00:31Z"))
    await server.call(ENGINE_STATUS)
    expect(counted).toEqual([{}, {}])
  })

  it("of each named key in the tenants its rows name, as engine_process_stats counts it, summed", async () => {
    const { counted, server } = counting()

    const status = await server.call(ENGINE_STATUS, {
      processDefinitionKeyIn: ["pulse-order", "pulse-dispatch"],
    })

    // pulse-dispatch's diagram draws no user task, so it counts 0 without a read.
    expect(status.tasks).toStrictEqual({ open: 2 })
    expect(status.unread).not.toContain("tasks")
    expect(counted).toEqual([{ bpmnProcessId: "pulse-order", tenantId: null }])
  })

  it("says a lower bound where the cluster stopped counting", async () => {
    const { server } = counting(() => Promise.resolve({ count: 10_000, atLeast: true }))

    const status = await server.call(ENGINE_STATUS)

    expect(status.tasks).toStrictEqual({ open: 10_000, openAtLeast: true })
  })

  it("leaves them null where the count failed, the status as read, and reads them again next time", async () => {
    let fails = true
    const { counted, server } = counting((filter) =>
      fails
        ? Promise.reject(new RuntimeError("unreachable", "The task count failed."))
        : worldRuntime().countOpenTasks(filter),
    )

    const status = await server.call(ENGINE_STATUS)
    expect(status).toMatchObject({ status: "warning", rootIncidentsTotal: 2, tasks: null })
    expect(status.unread).not.toContain("tasks")

    fails = false
    expect((await server.call(ENGINE_STATUS)).tasks).toStrictEqual({ open: 2 })
    expect(counted).toEqual([{}, {}])
  })
})
