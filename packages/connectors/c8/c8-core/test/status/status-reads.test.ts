import { BpmnProcessId, TenantId } from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ClusterStatus } from "../../src/status/cluster-status.js"
import { StatusReads } from "../../src/status/status-reads.js"
import { incident, OPTIONS, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's status read over one runtime, without floors", () => {
  test("reads the runtime's processes, its newest incidents, its jobs without retries and its open user tasks", async () => {
    const runtime = worldRuntime()
    const listDefinitions = vi.spyOn(runtime, "listDefinitions")
    const searchIncidents = vi.spyOn(runtime, "searchIncidents")
    const countJobs = vi.spyOn(runtime, "countJobs")
    const countOpenTasks = vi.spyOn(runtime, "countOpenTasks")
    const reads = StatusReads.over(runtime)

    const status = await ClusterStatus.read(reads, { keys: [], thresholds: THRESHOLDS }, OPTIONS)

    expect(reads.runtime).toBe(runtime)
    expect(status.rootIncidentsTotal).toBe(2)
    expect(listDefinitions).toHaveBeenCalledOnce()
    expect(searchIncidents.mock.calls).toEqual([[{}, { limit: 100 }]])
    expect(countJobs.mock.calls.map(([filter]) => filter.bpmnProcessId)).toEqual([
      "pulse-order",
      "pulse-label",
      "pulse-dispatch",
    ])
    expect(status.definitions.map(({ key, failedJobs }) => [key, failedJobs])).toEqual([
      ["pulse-order", 1],
      ["pulse-label", 1],
      ["pulse-dispatch", 0],
    ])
    expect(status.tasks).toStrictEqual({ open: 2 })
    expect(countOpenTasks.mock.calls).toEqual([[{}]])
  })

  test("scans each named process's incidents in every tenant alone", async () => {
    const searchIncidents = vi.fn(() => Promise.resolve({ items: [incident(1)] }))
    const reads = StatusReads.over(worldRuntime({ searchIncidents }))

    const scan = await reads.scan("pulse-order")

    expect(scan).toEqual({ items: [incident(1)], truncated: false })
    expect(searchIncidents.mock.calls).toEqual([
      [{ bpmnProcessId: BpmnProcessId("pulse-order") }, { limit: 100 }],
    ])
  })

  test("asks the runtime for the open user tasks as they are filtered", async () => {
    const countOpenTasks = vi.fn(() => Promise.resolve({ count: 3 }))
    const reads = StatusReads.over(worldRuntime({ countOpenTasks }))
    const filter = { bpmnProcessId: BpmnProcessId("pulse-order") }

    await expect(reads.countTasks(filter)).resolves.toEqual({ count: 3 })
    expect(countOpenTasks.mock.calls).toEqual([[filter]])
  })

  test("asks the runtime for each count as it is filtered", async () => {
    const countJobs = vi.fn(() => Promise.resolve({ count: 7, atLeast: true as const }))
    const reads = StatusReads.over(worldRuntime({ countJobs }))
    const filter = {
      bpmnProcessId: BpmnProcessId("pulse-label"),
      tenantId: TenantId("north"),
      withoutRetries: true as const,
    }

    await expect(reads.countJobs(filter)).resolves.toEqual({ count: 7, atLeast: true })
    expect(countJobs.mock.calls).toEqual([[filter]])
  })

  test("filters a scan by process only where it names one", () => {
    expect(StatusReads.scanFilter()).toStrictEqual({})
    expect(StatusReads.scanFilter("pulse-order")).toStrictEqual({
      bpmnProcessId: BpmnProcessId("pulse-order"),
    })
  })
})
