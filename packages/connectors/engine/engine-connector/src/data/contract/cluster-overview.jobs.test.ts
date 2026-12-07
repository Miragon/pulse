/**
 * The overview's and `engine_status`'s jobs without retries on a Camunda 8 cluster (#841, slice J5),
 * over the engine contract's runtime of a cluster (the kit's fake world, patched per case), as the
 * server registers the module beside nothing else: one count of a process's open jobs without
 * retries in its tenant for each process with an instance with incident or an open incident, the
 * scan's included where it raised the row past its statistics (as the process view counts it), 0
 * without a read for one that shows neither; a lower bound where the cluster stopped counting, in
 * the row and in
 * the total; an enrichment, so a failed count leaves every row and the total null, never 0, and is
 * read again on the next call; and each count on its floor of 30 s per engine and process for every
 * caller, which the overview and `engine_status` share.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import {
  type DefinitionSummary,
  type JobCount,
  type JobFilter,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

afterEach(() => {
  vi.useRealTimers()
})

/** The kit's world, each count of jobs it is asked recorded, `answer` in place of the world's. */
function countingWorld(
  asked: JobFilter[],
  answer?: (filter: JobFilter) => Promise<JobCount>,
  definitions?: (all: readonly DefinitionSummary[]) => readonly DefinitionSummary[],
) {
  const world = worldRuntime()
  return worldRuntime({
    ...(definitions === undefined
      ? {}
      : { listDefinitions: () => world.listDefinitions().then(definitions) }),
    countJobs: (filter) => {
      asked.push(filter)
      return answer?.(filter) ?? world.countJobs(filter)
    },
  })
}

type Row = { key: string; failedJobs: number | null; failedJobsAtLeast?: true }

const figuresOf = (rows: unknown) =>
  (rows as Row[]).map(({ key, failedJobs, failedJobsAtLeast }) => [
    key,
    failedJobs,
    failedJobsAtLeast === true,
  ])

describe("a cluster's jobs without retries on the overview and engine_status", () => {
  it("counts each process with an instance with incident in its tenant, one whose statistics show none 0 unread", async () => {
    const asked: JobFilter[] = []
    const quiet = (all: readonly DefinitionSummary[]) =>
      all.map((process) =>
        process.latest.bpmnProcessId === "pulse-dispatch"
          ? { ...process, withIncident: 0 }
          : process,
      )
    const runtime = countingWorld(asked, undefined, quiet)

    const overview = await clusterServer(() => runtime).call(ENGINE_COCKPIT_OVERVIEW_DATA)

    expect(figuresOf(overview.definitions)).toEqual([
      ["pulse-order", 1, false],
      ["pulse-label", 1, false],
      ["pulse-dispatch", 0, false],
    ])
    expect(overview.summary).toMatchObject({ totalFailedJobs: 2 })
    expect(overview.summary).not.toHaveProperty("totalFailedJobsAtLeast")
    expect(asked).toEqual([
      { bpmnProcessId: "pulse-order", tenantId: null, withoutRetries: true },
      { bpmnProcessId: "pulse-label", tenantId: null, withoutRetries: true },
    ])
  })

  it("counts a process the scan holds an incident of while its statistics show none yet, on every row", async () => {
    const asked: JobFilter[] = []
    const lagging = (all: readonly DefinitionSummary[]) =>
      all.map((process) =>
        process.latest.bpmnProcessId === "pulse-order"
          ? { ...process, withIncident: 0, incidents: 0 }
          : process,
      )
    const server = clusterServer(() => countingWorld(asked, undefined, lagging))

    const overview = await server.call(ENGINE_COCKPIT_OVERVIEW_DATA)
    const status = await server.call(ENGINE_STATUS)
    const process = await server.call(ENGINE_PROCESS_INCIDENTS_DATA, {
      processDefinitionKey: "pulse-order",
    })

    const order = { key: "pulse-order", incidentCount: 1, incidentCountAtLeast: true }
    expect(overview.definitions).toContainEqual(
      expect.objectContaining({ ...order, failedJobs: 1 }),
    )
    expect(status.definitions).toContainEqual(
      expect.objectContaining({ key: "pulse-order", incidents: 1, failedJobs: 1 }),
    )
    expect(process).toMatchObject({ incidentCount: 1, incidentCountAtLeast: true, failedJobs: 1 })
    expect(overview.summary).toMatchObject({ totalFailedJobs: 2 })
    // The process's count once; its view's counts per element count its charge apart (#841 J6).
    const ofOrder = asked.filter(({ bpmnProcessId }) => bpmnProcessId === "pulse-order")
    expect(ofOrder.filter(({ elementId }) => elementId === undefined)).toHaveLength(1)
  })

  it("says a count the cluster stopped at as a lower bound, in the row, the total and the facts", async () => {
    const capped = (filter: JobFilter) =>
      Promise.resolve(
        filter.bpmnProcessId === "pulse-order"
          ? { count: 10_000, atLeast: true as const }
          : { count: 1 },
      )
    const server = clusterServer(() => countingWorld([], capped))

    const [overview, status, facts] = await Promise.all([
      server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
      server.call(ENGINE_STATUS),
      server.facts(ENGINE_OPEN_COCKPIT, {}),
    ])

    expect(figuresOf(overview.definitions)[0]).toEqual(["pulse-order", 10_000, true])
    expect(figuresOf(status.definitions)).toEqual(figuresOf(overview.definitions))
    expect(overview.summary).toMatchObject({
      totalFailedJobs: 10_002,
      totalFailedJobsAtLeast: true,
    })
    expect(facts).toMatchObject({ totalFailedJobs: 10_002, totalFailedJobsAtLeast: true })
  })

  it("leaves every row's and the total unknown where a count failed, never 0, and reads them again", async () => {
    const asked: JobFilter[] = []
    let failing = true
    const flaky = () =>
      failing
        ? Promise.reject(new RuntimeError("unreachable", "The jobs count failed."))
        : Promise.resolve({ count: 1 })
    const server = clusterServer(() => countingWorld(asked, flaky))

    const [degraded, status] = await Promise.all([
      server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
      server.call(ENGINE_STATUS),
    ])
    failing = false
    const again = await server.call(ENGINE_COCKPIT_OVERVIEW_DATA)

    expect(figuresOf(degraded.definitions).map(([, count]) => count)).toEqual([null, null, null])
    expect(degraded.summary).toMatchObject({ totalFailedJobs: null, totalIncidents: 2 })
    expect(figuresOf(status.definitions).map(([, count]) => count)).toEqual([null, null, null])
    expect(status.status).toBe("warning")
    expect(again.summary).toMatchObject({ totalFailedJobs: 3 })
  })

  it("reads a process's count once in 30 s for the overview and engine_status, then anew", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const asked: JobFilter[] = []
    const runtime = countingWorld(asked)
    const server = clusterServer(() => runtime)

    await server.call(ENGINE_COCKPIT_OVERVIEW_DATA)
    await server.call(ENGINE_STATUS)
    expect(asked).toHaveLength(3)

    vi.setSystemTime(Date.now() + 30_001)
    await server.call(ENGINE_STATUS)
    expect(asked).toHaveLength(6)
  })
})
