import { BpmnProcessId, type DefinitionId, TenantId } from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { C8Runtime } from "../../src/c8-runtime.js"
import { ClusterStatus } from "../../src/status/cluster-status.js"
import { StatusReads } from "../../src/status/status-reads.js"
import { FakeCamundaRest } from "../support/fake-transport.js"
import { incident, OPTIONS, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

const ASKED = { keys: [], thresholds: THRESHOLDS }
const PROCESSES = { definitions: [], cut: true, listed: true }
const REVIEW = '<bpmn:userTask id="Activity_ReviewOrder" name="Review order">'
const CAMUNDA_TASK = "<bpmn:extensionElements><zeebe:userTask/></bpmn:extensionElements>"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's status read over c8-core's runtime", () => {
  test("reads the processes it names alone, else the whole cluster's past the cap, and keeps the contract's list", async () => {
    const runtime = C8Runtime.over(new FakeCamundaRest([]), {
      wordsOf: () => ({ message: "failed" }),
    })
    const listDefinitions = vi.spyOn(runtime, "listDefinitions").mockResolvedValue([])
    vi.spyOn(runtime, "describeEngine").mockResolvedValue({
      product: "Camunda 8",
      version: "8.10.8",
    })
    vi.spyOn(runtime, "scanIncidents").mockResolvedValue({ items: [], gone: [] })
    vi.spyOn(runtime, "countOpenTasks").mockResolvedValue({ count: 0 })
    const read = vi.spyOn(runtime, "readProcesses").mockResolvedValue(PROCESSES)
    const reads = StatusReads.over(runtime)

    await expect(ClusterStatus.read(reads, ASKED, OPTIONS)).resolves.toMatchObject({
      definitionsAtLeast: true,
    })
    await ClusterStatus.read(reads, { ...ASKED, keys: ["pulse-order"] }, OPTIONS)
    expect(read.mock.calls).toEqual([[[]], [["pulse-order"]]])
    expect(listDefinitions).not.toHaveBeenCalled()
    await expect(reads.definitions()).resolves.toEqual([])
    expect(listDefinitions).toHaveBeenCalledOnce()
  })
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
    expect(reads).not.toHaveProperty("processes")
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

  test("counts a named process's open user tasks with decision 13's guard, null where a Camunda user task runs unlisted", async () => {
    const world = worldRuntime()
    const countOpenTasks = vi.fn(() => Promise.resolve({ count: 0 }))
    const getDiagramXml = vi.fn(async (id: DefinitionId) =>
      (await world.getDiagramXml(id))?.replace(REVIEW, `${REVIEW}${CAMUNDA_TASK}`),
    )
    const reads = StatusReads.over(worldRuntime({ countOpenTasks, getDiagramXml }))

    const status = await ClusterStatus.read(reads, { ...ASKED, keys: ["pulse-order"] }, OPTIONS)
    const whole = await ClusterStatus.read(reads, ASKED, OPTIONS)

    expect(status.tasks).toBeNull()
    expect(status.unread).toContain("tasks")
    expect(getDiagramXml).toHaveBeenCalledOnce()
    expect(whole.tasks).toStrictEqual({ open: 0 })
    expect(countOpenTasks.mock.calls).toEqual([
      [{ bpmnProcessId: BpmnProcessId("pulse-order"), tenantId: null }],
      [{}],
    ])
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
