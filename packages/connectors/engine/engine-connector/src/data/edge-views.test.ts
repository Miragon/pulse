/**
 * The view opened where feeds and tools answer (`edgeView` of lib/engine/floor.ts): an answer whose
 * builder opens none and names its own time names its oldest read, on either dialect, and all a feed
 * reads goes through one runtime of the engine.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { floor, type Reading } from "../lib/engine/floor.js"
import { at, camunda7, clusterOver, instant, T0 } from "../lib/engine/floor.test-support.js"
import { dropAfterWrite } from "../lib/engine/per-engine.js"
import type { ResolvedEngine, RuntimeEngine } from "../lib/engine/resolve-engine.js"
import { contractFeed } from "./feeds.js"
import { readScreenForm } from "./json-forms.js"
import { routeFeed } from "./route-feeds.js"

const CTX = { healthThresholds: DEFAULT_VERDICT_THRESHOLDS }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a feed whose builder names its own time", () => {
  const kept = floor(({ sentAt }: Reading) => Promise.resolve(sentAt.getTime()))
  /** A builder that opens no view and forgets how old the rows it took are. */
  const forgets = async (_: object, engine: RuntimeEngine) => ({
    readAt: await kept(engine),
    asOf: new Date().toISOString(),
  })
  const about = { name: "x_data", title: "x", description: "x", shape: {} }
  const dialects = ["c7", "c8"] as const
  const route = routeFeed({ ...about, dialects, c7: forgets, contract: forgets })
  const screen = contractFeed({ ...about, dialects, engines: "contract", read: forgets })
  const shop = camunda7() as ResolvedEngine

  it.each([
    ["a route's of Camunda 7", route, shop],
    ["a route's of a cluster", route, clusterOver().engine],
    ["a screen's", screen, clusterOver().engine],
  ])("%s names its oldest read", async (_feed, feed, engine) => {
    await kept(engine)
    at(20)

    expect(await feed.read({}, engine, CTX)).toEqual({ readAt: T0, asOf: instant(0).toISOString() })
  })
})

describe("the engine screen's form", () => {
  it("names the older of its two reads, also after a write that dropped the newer alone", async () => {
    const reads = {
      describeEngine: vi.fn(() => Promise.resolve({ product: "Camunda", version: "8.10" })),
      listDefinitions: vi.fn(() => Promise.resolve([])),
    }
    const { engine, runtimes } = clusterOver(reads)
    Object.assign(engine, { provider: { branding: { displayName: "Camunda 8" } } })
    await readScreenForm(engine, { screen: "engine" })
    expect(runtimes).toHaveBeenCalledTimes(1)
    at(20)
    dropAfterWrite(engine.backend)
    const { data } = await readScreenForm(engine, { screen: "engine" })

    expect(data).toMatchObject({ asOf: instant(0).toISOString() })
    expect(reads.describeEngine).toHaveBeenCalledTimes(1)
    expect(reads.listDefinitions).toHaveBeenCalledTimes(2)
  })
})
