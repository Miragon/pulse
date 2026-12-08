import type { DefinitionSummary, IncidentCount } from "@miragon/pulse-engine-core"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { ClusterProcesses } from "../../src/model/cluster-processes.js"
import { ClusterStatus } from "../../src/status/cluster-status.js"
import type { ClusterIncidentScan } from "../../src/status/incident-scans.js"
import { incident, OPTIONS, processOf, THRESHOLDS, worldRuntime } from "../support/status-rows.js"

interface Processes {
  readonly definitions: readonly DefinitionSummary[]
  readonly cut?: boolean
  readonly listed?: boolean
  readonly openIncidents?: IncidentCount
}

function readsOf({ cut = false, listed = true, ...rest }: Processes, scan: ClusterIncidentScan) {
  return {
    runtime: worldRuntime(),
    definitions: vi.fn(() => Promise.reject(new Error("the status reads its processes apart"))),
    processes: vi.fn<(keys: readonly string[]) => Promise<ClusterProcesses>>(() =>
      Promise.resolve({ ...rest, cut, listed }),
    ),
    scan: vi.fn(() => Promise.resolve(scan)),
    countJobs: vi.fn(() => Promise.resolve({ count: 0 })),
    countTasks: vi.fn(() => Promise.resolve({ count: 1 })),
  }
}

function statusOf(reads: ReturnType<typeof readsOf>, keys: readonly string[] = []) {
  return ClusterStatus.read(reads, { keys, thresholds: THRESHOLDS }, OPTIONS)
}

const NONE: ClusterIncidentScan = { items: [], truncated: false }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a cluster's status over the processes it reads", () => {
  test("asks for the named processes alone, each once, without keys of spaces", async () => {
    const reads = readsOf({ definitions: [processOf("pulse-order", { running: 1 })] }, NONE)

    await statusOf(reads, ["pulse-order", " ", "pulse-label", "pulse-order"])
    await statusOf(reads)

    expect(reads.processes.mock.calls).toEqual([[["pulse-order", "pulse-label"]], [[]]])
    expect(reads.definitions).not.toHaveBeenCalled()
  })

  test("shows the processes it read past the cluster's cap as a lower bound, and counts by the cluster", async () => {
    const reads = readsOf(
      {
        definitions: [processOf("pulse-order", { running: 3, incidents: 1 })],
        cut: true,
        openIncidents: { count: 1 },
      },
      { items: [incident(1)], truncated: false },
    )

    const status = await statusOf(reads)

    expect(Object.keys(status).slice(3, 6)).toEqual([
      "definitions",
      "definitionsAtLeast",
      "incidents",
    ])
    expect(status).toMatchObject({
      status: "warning",
      definitionsAtLeast: true,
      rootIncidentsTotal: 1,
      truncated: ["definitions: those of the first 10,000 processes, more not read"],
    })
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
    expect(status.definitions.map(({ key }) => key)).toEqual(["pulse-order"])
  })

  test("judges ok past the cap where the cluster counts no open incident", async () => {
    const status = await statusOf(
      readsOf({ definitions: [], cut: true, openIncidents: { count: 0 } }, NONE),
    )

    expect(status).toMatchObject({
      status: "ok",
      definitions: [],
      definitionsAtLeast: true,
      rootIncidentsTotal: 0,
      tasks: { open: 1 },
    })
  })

  test("judges past the cap by the cluster's count where the scan stopped too, exact as the cluster counts", async () => {
    const items = Array.from({ length: 1000 }, (_, n) =>
      incident(n, { process: `beyond-${String(n)}` }),
    )
    const reads = readsOf(
      {
        definitions: [processOf("pulse-order", { running: 10, incidents: 10 })],
        cut: true,
        openIncidents: { count: 6000 },
      },
      { items, truncated: true },
    )

    const status = await statusOf(reads)

    expect(status).toMatchObject({
      status: "critical",
      rootIncidentsTotal: 6000,
      truncated: [
        "definitions: those of the first 10,000 processes, more not read",
        "incidents: 1000 of 6000 loaded",
      ],
    })
    expect(status).not.toHaveProperty("rootIncidentsAtLeast")
    expect(status.findings[0]?.message).toMatch(/^6000 open root incidents/)
  })

  test("says the cluster's count past the cap a lower bound where it stopped counting", async () => {
    const reads = readsOf(
      { definitions: [], cut: true, openIncidents: { count: 10_000, atLeast: true } },
      { items: [incident(1)], truncated: true },
    )

    await expect(statusOf(reads)).resolves.toMatchObject({
      rootIncidentsTotal: 10_000,
      rootIncidentsAtLeast: true,
    })
  })

  test("never counts below the processes it read past the cap, a lower bound where they say more", async () => {
    const reads = readsOf(
      {
        definitions: [processOf("pulse-order", { running: 7, incidents: 7 })],
        cut: true,
        openIncidents: { count: 5 },
      },
      NONE,
    )

    await expect(statusOf(reads)).resolves.toMatchObject({
      rootIncidentsTotal: 7,
      rootIncidentsAtLeast: true,
    })
  })

  test("names no lower bound where it read every process", async () => {
    const status = await statusOf(
      readsOf({ definitions: [processOf("pulse-order", { running: 1 })] }, NONE),
    )

    expect(status).not.toHaveProperty("definitionsAtLeast")
    expect(status).not.toHaveProperty("truncated")
  })

  test("judges a named key the cluster lacks where it lists other processes", async () => {
    const status = await statusOf(readsOf({ definitions: [] }, NONE), ["pulse-nowhere"])

    expect(status).toMatchObject({
      status: "warning",
      definitions: [],
      rootIncidentsTotal: 0,
      findings: [
        {
          severity: "warning",
          code: "UNKNOWN_KEY",
          message: "process definition key pulse-nowhere is not deployed",
        },
      ],
    })
  })

  test("judges nothing where the cluster lists no process to the client", async () => {
    const status = await statusOf(readsOf({ definitions: [], listed: false }, NONE), [
      "pulse-nowhere",
    ])

    expect(status).toMatchObject({ status: null, findings: [], rootIncidentsTotal: null })
  })
})
