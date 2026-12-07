/**
 * The same numbers on every surface (D2): a Camunda 8 cluster's jobs without retries (#841, slice
 * J5). c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9, whose charge of ORD-1002 and label of the instance DSP-3001 called ran
 * out of retries) served on loopback and read over the server's own Camunda 8 wire at the
 * recording's instant (recorded-cluster.test-support.ts). Each process the engine screen lists counts
 * the same jobs without retries on the overview's row, `engine_status`'s row, the cockpit's process
 * view, `engine_process_stats` (`now.failedJobs`) and the jobs view of its jobs without retries
 * (the KPI's drill), and the overview's total is the rows' sum. Where the cluster stopped counting
 * (Elasticsearch past 10,000, `capped`), each surface says the same count is a lower bound.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import {
  type FailedJobsReads,
  readFailedJobs,
} from "../../lib/core-adapter/c8-failed-jobs-reads.test-support.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
  filterOf,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

/** A count as every surface states it: its number and whether it is a lower bound. */
type Stated = readonly [number | null, boolean]

/** Each process's jobs without retries as each surface states them, by its key. */
function statedOf({ overview, status, processes }: FailedJobsReads) {
  return processes.map(({ key, process, jobs, stats }) => {
    const row = overview.definitions.find((candidate) => candidate.key === key)
    const listed = status.definitions.find((candidate) => candidate.key === key)
    const surfaces: Record<string, Stated> = {
      overview: [row?.failedJobs ?? null, row?.failedJobsAtLeast === true],
      status: [listed?.failedJobs ?? null, listed?.failedJobsAtLeast === true],
      process: [process.failedJobs, process.failedJobsAtLeast === true],
      stats: [stats.now.failedJobs, stats.now.failedJobsAtLeast === true],
      jobs: [jobs.failedCount, jobs.failedCountAtLeast === true],
    }
    return { key, surfaces }
  })
}

/** Every surface states each process's count alike, and the overview's total is their sum. */
function holdFailedJobs(reads: FailedJobsReads): Record<string, Stated> {
  const counted: Record<string, Stated> = {}
  for (const { key, surfaces } of statedOf(reads)) {
    const [first] = Object.values(surfaces)
    for (const [surface, stated] of Object.entries(surfaces)) {
      expect(stated, `${key} on ${surface}`).toEqual(first)
    }
    counted[key] = first
  }
  const { summary } = reads.overview
  const counts = Object.values(counted)
  expect([summary.totalFailedJobs, summary.totalFailedJobsAtLeast === true]).toEqual([
    counts.reduce((sum, [count]) => sum + (count ?? 0), 0),
    counts.some(([, atLeast]) => atLeast),
  ])
  expect(reads.status.unread).not.toContain("definitions.failedJobs")
  return counted
}

describe("a cluster's jobs without retries on the recorded cluster", () => {
  it("are counted alike on the overview, engine_status, the process view, engine_process_stats and the jobs view", async () => {
    const { engine, read } = await bootRecordedCluster()

    const counted = holdFailedJobs(await readFailedJobs(read))

    // The kit's world: ORD-1002's charge and the label DSP-3001 called ran out of retries.
    expect(counted).toEqual({
      "pulse-order": [1, false],
      "pulse-label": [1, false],
      "pulse-dispatch": [0, false],
    })
    expect(engine.unanswered).toEqual([])
  })
})

/** Whether `recorded` searches pulse-order's open jobs without retries. */
const ordersFailedJobs = (recorded: RecordedAnswer) => {
  const filter = filterOf(recorded)
  return (
    recorded.path === "/v2/jobs/search" &&
    filter.processDefinitionId === "pulse-order" &&
    filter.retries !== undefined
  )
}

describe("a lower bound on the recorded cluster: where the cluster stopped counting", () => {
  it("counts pulse-order's jobs without retries at least as many on every surface and in the total", async () => {
    const { engine, read } = await bootRecordedCluster(capped(ordersFailedJobs))

    const counted = holdFailedJobs(await readFailedJobs(read))

    expect(counted["pulse-order"]).toEqual([1, true])
    expect(counted["pulse-label"]).toEqual([1, false])
    expect(engine.unanswered).toEqual([])
  })
})
