/**
 * The same numbers on every surface (D2): a Camunda 8 cluster's jobs without retries per element
 * (#841, slice J6). c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9, whose charge of ORD-1002 and label of the instance DSP-3001 called ran
 * out of retries, every job naming its element) served on loopback and read over the server's own
 * Camunda 8 wire at the recording's instant (recorded-cluster.test-support.ts). For each process
 * the engine screen lists, `engine_activity_counts` counts its elements' jobs without retries,
 * the cockpit's process view shows the same per element, and where nothing is capped and every job
 * names its element they sum to the process's own count (J5's, the process view's and
 * `engine_process_stats`', read in the same scope, the process in its tenant); pulse-dispatch's
 * call activity, whose incident is its called instance's, holds none. Where the cluster stopped
 * counting an element's, or the process holds jobs without retries that name no element (8.9 with
 * Elasticsearch or OpenSearch, decision 5), the elements counted there are a lower bound on both
 * surfaces.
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

/** An element's jobs without retries as a surface states it: its count, whether a lower bound. */
type Stated = readonly [number | null, boolean]

/** Each process's elements that hold jobs without retries, as `engine_activity_counts` states them. */
function elementsOf({ processes }: FailedJobsReads): Record<string, Record<string, Stated>> {
  return Object.fromEntries(
    processes.map(({ key, counts, process }) => {
      const stated = (rows: readonly { activityId: string; failedJobs: number | null }[]) =>
        rows.map((row) => [row.activityId, [row.failedJobs, "failedJobsAtLeast" in row]] as const)
      // The process view shows each element's as the tool counts it.
      expect(stated(process.elements?.activities ?? []), key).toEqual(stated(counts.activities))
      const held = stated(counts.activities).filter(
        ([, [count, atLeast]]) => (count ?? 0) > 0 || atLeast,
      )
      return [key, Object.fromEntries(held)]
    }),
  )
}

/**
 * Each process's elements summed against its own count of jobs without retries (J5's); the tool
 * counts every element's, so one left null would make the sum no number.
 */
function sumsOf({ processes }: FailedJobsReads) {
  return processes.map(({ key, counts, process, stats }) => ({
    key,
    elements: counts.activities.reduce((sum, { failedJobs }) => sum + (failedJobs ?? NaN), 0),
    process: process.failedJobs,
    now: stats.now.failedJobs,
  }))
}

/**
 * Whether `recorded` counts a process's jobs without retries in its tenant at the element `element`
 * takes: every version of each process is counted, so its process in its tenant is the scope.
 */
const scopeCount = (element: (asked: unknown) => boolean) => (recorded: RecordedAnswer) => {
  const filter = filterOf(recorded)
  return (
    recorded.path === "/v2/jobs/search" &&
    filter.processDefinitionId !== undefined &&
    filter.retries !== undefined &&
    element(filter.elementId)
  )
}
const AT_CHARGE = scopeCount((asked) => asked === "Activity_ChargePayment")
const NAMING_NONE = scopeCount((asked) => JSON.stringify(asked) === '{"$exists":false}')

/** The recording's answers, each count `matches` names answered as holding one job. */
const holdingOne =
  (matches: (recorded: RecordedAnswer) => boolean) => (answers: readonly RecordedAnswer[]) =>
    answers.map((recorded) => {
      if (!matches(recorded) || !("answer" in recorded)) return recorded
      const answer = recorded.answer as { readonly page: Record<string, unknown> }
      return { ...recorded, answer: { ...answer, page: { ...answer.page, totalItems: 1 } } }
    })

describe("a cluster's jobs without retries per element on the recorded cluster", () => {
  it("sum to the process's own count, the call activity holding none", async () => {
    const { engine, read } = await bootRecordedCluster()

    const reads = await readFailedJobs(read)

    expect(elementsOf(reads)).toEqual({
      "pulse-order": { Activity_ChargePayment: [1, false] },
      "pulse-label": { Activity_RenderLabel: [1, false] },
      "pulse-dispatch": {},
    })
    for (const { key, elements, process, now } of sumsOf(reads)) {
      expect({ key, elements, now }).toEqual({ key, elements: process, now: process })
    }
    const dispatch = reads.processes.find(({ key }) => key === "pulse-dispatch")
    const call = dispatch?.counts.activities.find(
      ({ incidentsInCalledInstances }) => (incidentsInCalledInstances ?? 0) > 0,
    )
    expect(call).toMatchObject({ incidents: 0, incidentsInCalledInstances: 1, failedJobs: 0 })
    expect(engine.unanswered).toEqual([])
  })

  it.each([
    // The charge's count alone: the label's stays exact.
    ["the cluster stopped counting the element's", capped(AT_CHARGE), false],
    // Each process with an incident holds one: every element counted in it.
    ["a job of its process names no element", holdingOne(NAMING_NONE), true],
  ])("count an element a lower bound where %s", async (_, answers, label) => {
    const { engine, read } = await bootRecordedCluster(answers)

    const reads = await readFailedJobs(read)

    expect(elementsOf(reads)).toEqual({
      "pulse-order": { Activity_ChargePayment: [1, true] },
      "pulse-label": { Activity_RenderLabel: [1, label] },
      "pulse-dispatch": {},
    })
    expect(engine.unanswered).toEqual([])
  })
})
