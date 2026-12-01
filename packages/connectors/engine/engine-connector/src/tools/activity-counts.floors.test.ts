/**
 * `engine_activity_counts`' floor on a Camunda 8 cluster (#767, slice B2), over the kit's fake
 * engine on a camunda8 profile: the answer stands 30 s per engine and arguments for every caller
 * (owner decision Q9 of #767), an answer that misses an enrichment for none, and each version's
 * statistics are read with the answer that counts them, never kept apart from it, so an instance
 * migrated between two calls counts once.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { BpmnProcessId, type ProcessRuntime, RuntimeError } from "@miragon/pulse-engine-core"
import { FakeWorld } from "@miragon/pulse-engine-core/testing"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import type { ActivityCountsData } from "../data/activity-counts-data.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { clusterServer } from "./test-support/cluster-counts.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const { world } = FakeWorld.seed()
const ORDER_1 = world.definitionIds["order@1"]
const ORDER_2 = world.definitionIds["order@2"]

const LATEST_FAILURE = { message: "Cannot resolve identifier", at: "2026-10-21T08:00:02.000Z" }

const as = <T>(user: string, read: () => Promise<T>) =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, read)

const runningAt = (data: ActivityCountsData, activityId: string) =>
  data.activities.find((row) => row.activityId === activityId)?.running

describe("engine_activity_counts' floor on a cluster: per engine, every caller's", () => {
  it("answers a second caller within 30 s from the first one's read, and reads anew after", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-11-30T12:00:00Z") })
    const { asked, counts } = clusterServer(runtime)
    const args = { processDefinitionKey: "pulse-order" }

    const ada = await as("ada", () => counts(args))
    const bob = await as("bob", () => counts(args))
    expect(bob).toStrictEqual(ada)
    expect(asked.versions).toHaveLength(1)

    vi.setSystemTime(Date.parse("2026-11-30T12:00:31Z"))
    await as("bob", () => counts(args))
    expect(asked.versions).toHaveLength(2)
  })

  it("keeps no answer an enrichment misses, and reads each version with each answer", async () => {
    let fail = true
    const flaky = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      searchIncidents: (filter, page) => {
        if (!fail) return engine.searchIncidents(filter, page)
        fail = false
        return Promise.reject(new RuntimeError("unreachable", "The search failed."))
      },
    })
    const { asked, counts } = clusterServer(runtime, { patch: flaky })

    const degraded = await counts({ processDefinitionKey: "pulse-order" })
    const again = await counts({ processDefinitionKey: "pulse-order" })
    await counts({ processDefinitionKey: "pulse-order", version: 1 })
    await counts({ processDefinitionKey: "pulse-order" })

    const latest = (data: ActivityCountsData) => data.activities.map((each) => each.latestIncident)
    expect(latest(degraded)).toStrictEqual([null, null])
    expect(latest(again)).toStrictEqual([null, LATEST_FAILURE])
    expect(asked.versions).toHaveLength(3)
    expect(asked.statistics.sort()).toStrictEqual(
      [ORDER_1, ORDER_1, ORDER_1, ORDER_2, ORDER_2].sort(),
    )
  })

  it("counts an instance migrated between a version's call and the key's once", async () => {
    const { engine, counts } = clusterServer(runtime)

    const first = await counts({ processDefinitionKey: "pulse-order", version: 1 })
    const plan = await engine.proposeMigration(ORDER_1, ORDER_2)
    const bulk = await engine.migrateInstances(plan, [world.instanceIds["ORD-1001"]])
    expect(await engine.getBulkOperation(bulk)).toMatchObject({ state: "ended", completed: 1 })
    const every = await counts({ processDefinitionKey: "pulse-order" })

    const versions = await engine.listVersions(BpmnProcessId("pulse-order"), null)
    expect(versions.map(({ running }) => running)).toStrictEqual([2, 1])
    expect(runningAt(first, "Activity_ReviewOrder")).toBe(1)
    expect(runningAt(every, "Activity_ReviewOrder")).toBe(2)
  })
})
