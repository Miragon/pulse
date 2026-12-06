/**
 * `engine_process_stats`' floor on a Camunda 8 cluster (#767, slice B4), over the kit's fake engine
 * on a camunda8 profile: an answer stands 30 s per configured engine and arguments for every caller
 * (owner decision Q9 of #767), since every caller reads a cluster through the server's one client,
 * and the builds of distinct ranges go one at a time per engine in their own turn, as Camunda 7's
 * do (process-stats-floor.wire.test.ts holds Camunda 7's per caller). An answer that misses its
 * diagram is kept for no one (process-stats.cluster.test.ts).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { statsServer } from "./test-support/cluster-stats.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const as = <T>(user: string, read: () => Promise<T>) =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, read)

const ORDER = { processDefinitionKey: "pulse-order", bucket: "day", from: "2026-10-20" }

/** The day both cases run on, so their ranges stay a few day buckets long whatever the date. */
const NOW = Date.parse("2026-10-21T12:00:00Z")

/** Lets every settled promise's callbacks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("engine_process_stats' floor on a cluster: per engine, every caller's", () => {
  it("answers a second caller within 30 s from the first one's build, and builds anew after", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const { asked, stats } = statsServer(runtime)

    const ada = await as("ada", () => stats(ORDER))
    const bob = await as("bob", () => stats(ORDER))
    expect(bob).toStrictEqual(ada)
    expect(asked.versions).toHaveLength(1)
    expect(asked.counts).toHaveLength(8)

    vi.setSystemTime(Date.parse("2026-10-21T12:00:31Z"))
    await as("bob", () => stats(ORDER))
    expect(asked.versions).toHaveLength(2)
  })

  it("builds the ranges of an engine one at a time, whoever asks", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => (release = resolve))
    let first = true
    const holding = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      listVersions: async (process, tenant) => {
        if (first) {
          first = false
          await held
        }
        return engine.listVersions(process, tenant)
      },
    })
    const { asked, stats } = statsServer(runtime, { patch: holding })

    const one = as("ada", () => stats(ORDER))
    const other = as("bob", () => stats({ ...ORDER, from: "2026-10-19" }))
    await settle()
    expect(asked.versions).toHaveLength(1)
    const started = asked.counts.length

    release()
    const [byAda, byBob] = await Promise.all([one, other])
    expect(asked.versions).toHaveLength(2)
    expect(started).toBe(4)
    expect(byAda.range.from).toBe("2026-10-20T00:00:00.000Z")
    expect(byBob.range.from).toBe("2026-10-19T00:00:00.000Z")
  })
})
