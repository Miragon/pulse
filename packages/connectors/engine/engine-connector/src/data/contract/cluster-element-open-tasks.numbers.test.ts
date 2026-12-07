/**
 * The same numbers on every surface (D2): a Camunda 8 cluster's open user tasks per element (#841,
 * slice U3). c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9, whose ORD-1001 and ORD-2001 wait at pulse-order's review, a Camunda user
 * task) served on loopback and read over the server's own Camunda 8 wire at the recording's
 * instant (recorded-cluster.test-support.ts). For each process the engine screen lists,
 * `engine_activity_counts` counts at each element the user task waits of the instances that run
 * there, each as the web app's instance screen shows it (its own waits, never a called instance's),
 * and the cockpit's process view shows the same per element. Where the cluster stopped counting an
 * element's, both say a lower bound; where it lists no task at a Camunda user task that runs a
 * token (a grant the client lacks, or its exporter lagging: decision 13), both say none is known
 * (null), never 0.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import {
  type ProcessOpenTasks,
  readOpenTasks,
} from "../../lib/core-adapter/c8-open-tasks-reads.test-support.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
  filterOf,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

/** An element's open user tasks as a surface states them: the count, and whether a lower bound. */
type Stated = readonly [number | null, boolean]

interface TaskRow {
  readonly activityId: string
  readonly openTasks: number | null
  readonly openTasksAtLeast?: true
}

/** The elements whose open user tasks a surface states as any but none. */
const stated = (rows: readonly TaskRow[]): Record<string, Stated> =>
  Object.fromEntries(
    rows.flatMap((row) =>
      row.openTasks === 0 ? [] : [[row.activityId, [row.openTasks, row.openTasksAtLeast === true]]],
    ),
  )

/** The user task waits of the instances a process runs, its own and never a called instance's. */
function waitsOf({ running, instances }: ProcessOpenTasks): Record<string, Stated> {
  expect(running.next).toBeNull()
  const waiting: Record<string, number> = {}
  for (const { kind, elementId, liesIn } of instances.flatMap(({ waits }) => waits)) {
    if (kind === "userTask" && liesIn === null) waiting[elementId] = (waiting[elementId] ?? 0) + 1
  }
  return Object.fromEntries(Object.entries(waiting).map(([id, count]) => [id, [count, false]]))
}

/** Each process's elements as the tool states them, the process view held to the same. */
function elementsOf(
  processes: readonly ProcessOpenTasks[],
): Record<string, Record<string, Stated>> {
  return Object.fromEntries(
    processes.map(({ key, counts, process }) => {
      expect(stated(process.elements?.activities ?? []), key).toEqual(stated(counts.activities))
      return [key, stated(counts.activities)]
    }),
  )
}

/** Whether `recorded` is a search of user tasks at pulse-order's review. */
const atReview = (recorded: RecordedAnswer) =>
  recorded.path === "/v2/user-tasks/search" &&
  filterOf(recorded).elementId === "Activity_ReviewOrder"

/** The recording's answers, every search of user tasks at the review answered as listing none. */
const noneListed = (answers: readonly RecordedAnswer[]) =>
  answers.map((recorded) => {
    if (!atReview(recorded) || !("answer" in recorded)) return recorded
    const answer = recorded.answer as { readonly page: Record<string, unknown> }
    return { ...recorded, answer: { items: [], page: { ...answer.page, totalItems: 0 } } }
  })

describe("a cluster's open user tasks per element on the recorded cluster", () => {
  it("are the user task waits of the instances that run there, on the tool and the process view", async () => {
    const { engine, read } = await bootRecordedCluster()

    const processes = await readOpenTasks(read)

    const elements = elementsOf(processes)
    expect(elements).toEqual({
      "pulse-order": { Activity_ReviewOrder: [2, false] },
      "pulse-label": {},
      "pulse-dispatch": {},
    })
    for (const each of processes) expect(elements[each.key], each.key).toEqual(waitsOf(each))
    const order = processes.find(({ key }) => key === "pulse-order")
    const review = order?.counts.activities.find(({ openTasks }) => (openTasks ?? 0) > 0)
    expect(Date.parse(review?.oldestOpenTask ?? "")).toBeLessThanOrEqual(
      Date.parse(order?.counts.asOf ?? ""),
    )
    expect(engine.unanswered).toEqual([])
  })

  it.each([
    ["stopped counting them", capped(atReview), [2, true]],
    ["lists none at a Camunda user task that runs a token", noneListed, [null, false]],
  ] as const)("say so where the cluster %s", async (_, answers, review) => {
    const { engine, read } = await bootRecordedCluster(answers)

    const processes = await readOpenTasks(read)

    expect(elementsOf(processes)["pulse-order"]).toEqual({ Activity_ReviewOrder: review })
    expect(engine.unanswered).toEqual([])
  })
})
