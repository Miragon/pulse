import {
  BpmnProcessId,
  type DefinitionSummary,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ClusterStatus, type ClusterStatusReads } from "../../src/status/cluster-status.js"
import { type ClusterIncidentScan, IncidentScans } from "../../src/status/incident-scans.js"
import { incident, OPTIONS, processOf, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

const UNREAD = [
  "incidentsTotal",
  "propagated",
  "externalTasks",
  "jobs",
  "batches",
  "definitions.versions",
]

function readsOver(runtime: ProcessRuntime): ClusterStatusReads {
  return {
    runtime,
    definitions: () => runtime.listDefinitions(),
    scan: (bpmnProcessId) =>
      IncidentScans.walk(
        runtime,
        bpmnProcessId === undefined ? {} : { bpmnProcessId: BpmnProcessId(bpmnProcessId) },
      ),
    countJobs: (filter) => runtime.countJobs(filter),
    countTasks: (filter) => runtime.countOpenTasks(filter),
  }
}

function readsOf(definitions: readonly DefinitionSummary[], scan: ClusterIncidentScan) {
  return {
    runtime: worldRuntime(),
    definitions: vi.fn(() => Promise.resolve(definitions)),
    scan: vi.fn((bpmnProcessId?: string) => {
      const items = scan.items.filter(
        ({ definition }) =>
          bpmnProcessId === undefined || definition.bpmnProcessId === bpmnProcessId,
      )
      return Promise.resolve({ items, truncated: scan.truncated })
    }),
    countJobs: vi.fn(() => Promise.resolve({ count: 1 })),
    countTasks: vi.fn(() => Promise.resolve({ count: 1 })),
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

describe("a cluster's status", () => {
  test("answers Camunda 7's keys in their order over the kit's world, what a cluster cannot read null", async () => {
    const status = await statusOf(readsOver(worldRuntime()))

    expect(Object.keys(status)).toEqual([
      "engine",
      "status",
      "findings",
      "definitions",
      "incidents",
      "rootIncidentsTotal",
      "outsideAnyProcess",
      "incidentsTotal",
      "propagated",
      "externalTasks",
      "jobs",
      "tasks",
      "batches",
      "unread",
    ])
    expect(status).toMatchObject({
      engine: { version: "1.0.0", latencyMs: 0 },
      status: "warning",
      rootIncidentsTotal: 2,
      outsideAnyProcess: { count: 0, atLeast: false },
      incidentsTotal: null,
      propagated: null,
      externalTasks: null,
      jobs: null,
      tasks: { open: 2 },
      batches: null,
      unread: UNREAD,
    })
    expect(status.definitions.map(({ key, failedJobs }) => [key, failedJobs])).toEqual([
      ["pulse-order", 1],
      ["pulse-label", 1],
      ["pulse-dispatch", 0],
    ])
    expect(status.incidents).toHaveLength(2)
    expect(status.findings).toHaveLength(2)
  })

  test("times what the cluster says it is, read first, before its processes and its scan", async () => {
    const asked: string[] = []
    const base = worldRuntime()
    const runtime = worldRuntime({
      describeEngine: () => {
        asked.push("version")
        vi.setSystemTime(Date.now() + 42)
        return base.describeEngine()
      },
    })
    const reads = readsOver(runtime)

    const status = await statusOf({
      runtime,
      definitions: () => {
        asked.push("processes")
        return reads.definitions()
      },
      scan: () => {
        asked.push("scan")
        return reads.scan()
      },
      countJobs: (filter) => {
        asked.push(`jobs of ${filter.bpmnProcessId ?? ""}`)
        return reads.countJobs(filter)
      },
      countTasks: (filter) => {
        asked.push(`tasks of ${filter.bpmnProcessId ?? "the cluster"}`)
        return reads.countTasks(filter)
      },
    })

    expect(status.engine).toEqual({ version: "1.0.0", latencyMs: 42 })
    expect(asked).toEqual([
      "version",
      "processes",
      "scan",
      "jobs of pulse-order",
      "jobs of pulse-label",
      "jobs of pulse-dispatch",
      "tasks of the cluster",
    ])
  })

  test("scans each named process once, without keys of spaces, and stands no outside count beside them", async () => {
    const reads = readsOf([processOf("pulse-order", { running: 1, incidents: 1 })], {
      items: [incident(1)],
      truncated: false,
    })

    const status = await statusOf(reads, ["pulse-order", " ", "", "pulse-nowhere", "pulse-order"])

    expect(reads.scan.mock.calls).toEqual([["pulse-order"], ["pulse-nowhere"]])
    expect(status).not.toHaveProperty("outsideAnyProcess")
    expect(status.definitions.map(({ key }) => key)).toEqual(["pulse-order"])
    expect(status.findings.map(({ code }) => code)).toEqual(["INCIDENTS", "UNKNOWN_KEY"])
  })

  test("scans the whole cluster once without keys", async () => {
    const reads = readsOf([processOf("pulse-order", { running: 1 })], {
      items: [],
      truncated: false,
    })

    const status = await statusOf(reads, [" "])

    expect(reads.scan.mock.calls).toEqual([[]])
    expect(status).toMatchObject({ status: "ok", rootIncidentsTotal: 0, findings: [] })
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
  })

  test("names a lower bound and a cut scan, in their places", async () => {
    const items = Array.from({ length: 1000 }, (_, n) => incident(n))
    const reads = readsOf(
      [processOf("pulse-order", { running: 2, incidents: 10_000, incidentsAtLeast: true })],
      { items, truncated: true },
    )

    const status = await statusOf(reads)

    expect(Object.keys(status).slice(5, 8)).toEqual([
      "rootIncidentsTotal",
      "rootIncidentsAtLeast",
      "outsideAnyProcess",
    ])
    expect(Object.keys(status).slice(-2)).toEqual(["unread", "truncated"])
    expect(status).toMatchObject({
      status: "critical",
      rootIncidentsTotal: 10_000,
      rootIncidentsAtLeast: true,
      truncated: ["incidents: 1000 of at least 10000 loaded"],
    })
  })

  test("says how many of the exact count a cut scan loaded", async () => {
    const items = Array.from({ length: 1000 }, (_, n) => incident(n))
    const reads = readsOf([processOf("pulse-order", { incidents: 1500 })], {
      items,
      truncated: true,
    })

    const status = await statusOf(reads)

    expect(status.truncated).toEqual(["incidents: 1000 of 1500 loaded"])
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
  })

  test("judges and counts nothing where the cluster lists no process, never ok or 0", async () => {
    const reads = readsOf([], { items: [incident(1)], truncated: false })

    const status = await statusOf(reads, ["pulse-order"])

    expect(status).toMatchObject({
      status: null,
      findings: [],
      definitions: [],
      rootIncidentsTotal: null,
      tasks: null,
      unread: ["rootIncidentsTotal", "tasks", ...UNREAD],
    })
    expect(reads.countTasks).not.toHaveBeenCalled()
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
    expect(status.incidents).toHaveLength(1)
  })
})
