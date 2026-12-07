/**
 * A process's numbers on a real Camunda 8 cluster (#767, slice B4), the check
 * c8-runtime.engine.test.ts runs on its seeded world through the model tool `engine_process_stats`
 * over the last 14 days by day in UTC, which hold the seed: running and instances with an incident
 * what the web app's process screen shows of each version, summed (D2); pulse-order's one open root
 * incident and its one job without retries (ORD-1002's charge); its two open user tasks (ORD-1001's
 * and ORD-2001's reviews, #841 U4); its four instances started and the one that ended (ORD-1003, by
 * express), in the range, in its buckets summed and in the last 24 hours, each the contract's count
 * of the key in that window; the latest diagram's end events listed; and null for what the engine
 * contract does not hold, named in `unread`. The suite reads, never writes, so the reads it compares
 * are of the same world.
 */

import { WORLD_PROCESS } from "@miragon/pulse-engine-core/testing"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ProcessStatsData } from "../../data/process-stats-data.js"
import { ENGINE_PROCESS_STATS, ENGINE_SCREEN_PROCESS_DATA } from "../../tool-names.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** A count of the answer as a number, where the cluster gave an exact one. */
const exact = (count: unknown): number => {
  expect(typeof count).toBe("number")
  return count as number
}

/** The check: pulse-order's numbers against its process screen and the kit's world. */
export async function clusterProcessNumbers(read: ClusterRead): Promise<void> {
  const process = WORLD_PROCESS.order
  const [stats, screen] = await Promise.all([
    read<ProcessStatsData>(ENGINE_PROCESS_STATS, { processDefinitionKey: process, bucket: "day" }),
    read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process }),
  ])
  const sum = (count: (version: ProcessScreenData["versions"][number]) => number) =>
    screen.versions.reduce((total, version) => total + count(version), 0)
  expect(stats.now).toStrictEqual({
    running: sum(({ running }) => running),
    incidents: 1,
    withIncident: sum(({ withIncident }) => withIncident),
    // ORD-1002's charge ran out of retries (#841 J5).
    failedJobs: 1,
    // ORD-1001 and ORD-2001 wait at the review, a Camunda user task (#841 U4).
    openTasks: 2,
    startedLast24h: 4,
    endedLast24h: 1,
  })
  expect(stats.now).toMatchObject({ running: 3, withIncident: 1 })
  expect(stats.versions).toMatchObject({ count: 2, latestVersion: 2 })
  expect(stats.totals).toStrictEqual({ started: 4, ended: 1 })
  const buckets = (series: "started" | "ended") =>
    stats.buckets.reduce((total, bucket) => total + exact(bucket[series]), 0)
  expect([buckets("started"), buckets("ended")]).toStrictEqual([4, 1])
  expect(stats.endEvents.map(({ activityId, ended }) => [activityId, ended])).toStrictEqual([
    ["Event_OrderReviewed", null],
    ["Event_PaymentCharged", null],
    ["Event_ShippedExpress", null],
  ])
  expect(stats).toMatchObject({
    history: { timeToLiveDays: null, keptFrom: null, recorded: true },
    durations: null,
  })
  expect(stats.unread).toContain("durations")
  expect(stats.unread).not.toContain("now.openTasks")
}
