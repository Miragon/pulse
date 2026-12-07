/**
 * The floor of a Camunda 8 cluster's counts of jobs without retries (#841, slice J5) on a cluster of
 * many processes in trouble at once: it keeps a count per process however many there are, past the
 * 256 answers a screen's floor keeps per engine, so a second overview and `engine_status` within
 * 30 s read none again; and `engine_status`, which shows ten rows, counts those ten alone.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { BpmnProcessId, type DefinitionSummary, type JobFilter } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { MAX_STATUS_ROWS } from "../../lib/core-adapter/composites.js"
import { ENGINE_COCKPIT_OVERVIEW_DATA, ENGINE_STATUS } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
})

/** Processes in trouble at once: past the 256 answers a screen's floor keeps per engine. */
const PROCESSES = 300

/** The kit's world with `PROCESSES` processes, each with an instance with incident. */
function troubledCluster(asked: JobFilter[]) {
  const world = worldRuntime()
  const many = async (): Promise<DefinitionSummary[]> => {
    const [first] = await world.listDefinitions()
    if (first === undefined) throw new Error("the kit's world lists no process")
    return Array.from({ length: PROCESSES }, (_, n) => ({
      ...first,
      latest: { ...first.latest, bpmnProcessId: BpmnProcessId(`process-${String(n)}`) },
      running: 1,
      withIncident: 1,
      incidents: 1,
    }))
  }
  return worldRuntime({
    listDefinitions: many,
    countJobs: (filter) => {
      asked.push(filter)
      return Promise.resolve({ count: 1 })
    },
  })
}

describe("the floor of a cluster's jobs without retries", () => {
  it("keeps a count per process past a screen floor's 256, so the next views in 30 s read none", async () => {
    const asked: JobFilter[] = []
    const runtime = troubledCluster(asked)
    const server = clusterServer(() => runtime)

    const first = await server.call(ENGINE_COCKPIT_OVERVIEW_DATA)
    expect(asked).toHaveLength(PROCESSES)
    const again = await server.call(ENGINE_COCKPIT_OVERVIEW_DATA)
    const status = await server.call(ENGINE_STATUS)

    expect(asked).toHaveLength(PROCESSES)
    expect(first.summary).toMatchObject({ totalFailedJobs: PROCESSES })
    expect(again.summary).toEqual(first.summary)
    expect(status.definitions).toHaveLength(MAX_STATUS_ROWS)

    vi.setSystemTime(Date.now() + 30_001)
    await server.call(ENGINE_COCKPIT_OVERVIEW_DATA)
    expect(asked).toHaveLength(2 * PROCESSES)
  })

  it("counts the jobs of the rows engine_status shows alone", async () => {
    const asked: JobFilter[] = []
    const runtime = troubledCluster(asked)

    const status = await clusterServer(() => runtime).call(ENGINE_STATUS)

    const rows = status.definitions as { key: string; failedJobs: number | null }[]
    expect(rows.map(({ failedJobs }) => failedJobs)).toEqual(Array(MAX_STATUS_ROWS).fill(1))
    expect(asked.map(({ bpmnProcessId }) => bpmnProcessId).sort()).toEqual(
      rows.map(({ key }) => key).sort(),
    )
    expect(status.truncated).toContain(`definitions: ${MAX_STATUS_ROWS} of ${PROCESSES} shown`)
  })
})
