/**
 * The same numbers on every surface (D2): a Camunda 8 cluster's open user tasks of a process (#841,
 * slice U4) where its counts stop or its tasks go unlisted, on c8-core's recorded status engine
 * (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9, whose ORD-1001 and ORD-2001 wait
 * at pulse-order's review, a Camunda user task) served on loopback and read over the server's own
 * Camunda 8 wire at the recording's instant (recorded-cluster.test-support.ts). Where the cluster
 * stopped counting pulse-order's tasks, `engine_process_stats`, `engine_status` of its key and
 * `engine_activity_counts` at its review each say a lower bound. Where it lists none of them while
 * the review runs its two tokens (a client without the READ_USER_TASK grant, or an exporter that
 * lags: decision 13), `engine_process_stats` says none is known (null), never 0, as the review does
 * on `engine_activity_counts`: the process's sum is null where an element of it is. `engine_status`
 * of its key says null too, named in `unread` (#941 call 2), and its rule says so: decision 13
 * guards an element, a process and a status of named keys, not the whole cluster's total, which
 * the issue leaves to the documented grant. The CLI's `pulse status` of the same keys over the same
 * answers says null too, named in `unread` (its
 * src/cli/status-world-c8.unlisted-tasks.numbers.test.ts), by the one guard both run, c8-core's
 * `ProcessTasks` (#941). Where the cluster's
 * statistics read no instance of pulse-order (a client without the READ_PROCESS_INSTANCE grant)
 * while it lists both reviews, `engine_process_stats` counts the 2 listed, as `engine_status` of
 * its key does (#941, owner decision of 2026-12-15), never 0 without a read;
 * `engine_activity_counts`, which names an element by those statistics alone, names none there.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import type { ActivityCountsData } from "../activity-counts-data.js"
import type { ProcessStatsData } from "../process-stats-data.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_PROCESS_STATS, ENGINE_STATUS } from "../../tool-names.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
  filterOf,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

type Read = Awaited<ReturnType<typeof bootRecordedCluster>>["read"]

/** What `engine_status` says of the open user tasks, and how. */
interface StatusTasks {
  readonly tasks: unknown
  readonly unread: readonly string[]
  readonly statusRule: string
}

/** Whether `recorded` is a search of pulse-order's user tasks, at an element or in its tenant. */
const ofOrder = (recorded: RecordedAnswer) =>
  recorded.path === "/v2/user-tasks/search" &&
  filterOf(recorded).processDefinitionId === "pulse-order"

/**
 * Whether `recorded` is a search that finds pulse-order's user tasks: a cluster stops counting
 * only where it found some, never at an element that holds none (the charge, read for order@1's
 * token there).
 */
const findsOrder = (recorded: RecordedAnswer) =>
  ofOrder(recorded) &&
  "answer" in recorded &&
  (recorded.answer as { readonly page: { readonly totalItems: number } }).page.totalItems > 0

/** Whether `recorded` is a search of user tasks, the whole cluster's among them. */
const ofAny = (recorded: RecordedAnswer) => recorded.path === "/v2/user-tasks/search"

/** The recording's answers, every search `matches` names answered as listing none. */
const listingNone =
  (matches: (recorded: RecordedAnswer) => boolean) => (answers: readonly RecordedAnswer[]) =>
    answers.map((recorded) => {
      if (!matches(recorded) || !("answer" in recorded)) return recorded
      const answer = recorded.answer as { readonly page: Record<string, unknown> }
      return { ...recorded, answer: { items: [], page: { ...answer.page, totalItems: 0 } } }
    })

/** The recording's answers, every search of pulse-order's user tasks answered as listing none. */
const noneListed = listingNone(ofOrder)

/** Whether `recorded` is a statistics read of the cluster's processes or of pulse-order's. */
const statisticsOfOrder = (recorded: RecordedAnswer) =>
  recorded.path.includes("/statistics/") &&
  (recorded.path === "/v2/process-definitions/statistics/process-instances" ||
    filterOf(recorded).processDefinitionId === "pulse-order")

/**
 * The recording's answers, the statistics reading no instance of pulse-order: its rows gone from
 * the processes' and from its versions'.
 */
const orderUnread = (answers: readonly RecordedAnswer[]) =>
  answers.map((recorded) => {
    if (!statisticsOfOrder(recorded) || !("answer" in recorded)) return recorded
    const answer = recorded.answer as {
      readonly items: readonly { readonly processDefinitionId: string }[]
      readonly page: Record<string, unknown>
    }
    const items = answer.items.filter(
      ({ processDefinitionId }) => processDefinitionId !== "pulse-order",
    )
    return { ...recorded, answer: { items, page: { ...answer.page, totalItems: items.length } } }
  })

/** pulse-order's open user tasks on its numbers and at its review. */
async function orderTasks(read: Read) {
  const [stats, counts] = await Promise.all([
    read<ProcessStatsData>(ENGINE_PROCESS_STATS, {
      processDefinitionKey: "pulse-order",
      bucket: "day",
    }),
    read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: "pulse-order" }),
  ])
  const review = counts.activities.find(({ activityId }) => activityId === "Activity_ReviewOrder")
  return { process: stats.now, review }
}

describe("a process's open user tasks on the recorded cluster", () => {
  it("are a lower bound on every surface where the cluster stopped counting them", async () => {
    const { engine, read } = await bootRecordedCluster(capped(findsOrder))

    const { process, review } = await orderTasks(read)
    const status = await read<{ tasks: unknown }>(ENGINE_STATUS, {
      processDefinitionKeyIn: C8_STATUS_ENGINE.byKey,
    })

    expect(process).toMatchObject({ openTasks: 2, openTasksAtLeast: true })
    expect(review).toMatchObject({ openTasks: 2, openTasksAtLeast: true })
    expect(status.tasks).toEqual({ open: 2, openAtLeast: true })
    expect(engine.unanswered).toEqual([])
  })

  it("are unknown where the cluster lists none while a Camunda user task runs, as at the element and in the status of its key", async () => {
    const { engine, read } = await bootRecordedCluster(noneListed)

    const { process, review } = await orderTasks(read)
    const status = await read<StatusTasks>(ENGINE_STATUS, {
      processDefinitionKeyIn: C8_STATUS_ENGINE.byKey,
    })

    expect(process.openTasks).toBeNull()
    expect(process).not.toHaveProperty("openTasksAtLeast")
    expect(review).toMatchObject({ running: 2, openTasks: null })
    expect(status.tasks).toBeNull()
    expect(status.unread).toContain("tasks")
    expect(status.statusRule).toContain(
      "with keys it counts each key as engine_process_stats does where its versions run, else " +
        "what the cluster lists of it: tasks null, named in unread, where a key's running " +
        "instance may wait at a Camunda user task and the cluster lists none of them",
    )
    expect(engine.unanswered).toEqual([])
  })

  it("are what the cluster lists where its statistics read no instance, as in the status of its key", async () => {
    const { engine, read } = await bootRecordedCluster(orderUnread)

    const stats = await read<ProcessStatsData>(ENGINE_PROCESS_STATS, {
      processDefinitionKey: "pulse-order",
      bucket: "day",
    })
    const status = await read<StatusTasks>(ENGINE_STATUS, {
      processDefinitionKeyIn: C8_STATUS_ENGINE.byKey,
    })

    const counts = await read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, {
      processDefinitionKey: "pulse-order",
    })

    expect(stats.now).toMatchObject({ running: 0, withIncident: 0, openTasks: 2 })
    // engine_activity_counts names an element by the statistics alone, so it names none and
    // says no 0 at one.
    expect(counts.activities).toEqual([])
    expect(status.tasks).toEqual({ open: 2 })
    expect(status.unread).not.toContain("tasks")
    expect(engine.unanswered).toEqual([])
  })

  it("leave the whole cluster's status counting what it lists where it lists none of them", async () => {
    const { engine, read } = await bootRecordedCluster(listingNone(ofAny))

    const status = await read<StatusTasks>(ENGINE_STATUS, {})

    expect(status.tasks).toEqual({ open: 0 })
    expect(status.unread).not.toContain("tasks")
    expect(status.statusRule).toContain(
      "tasks.open counts the open user tasks the cluster lists to the server, job-worker ones " +
        "among them, none of its Camunda user tasks for a client without the READ_USER_TASK grant",
    )
    expect(engine.unanswered).toEqual([])
  })
})
