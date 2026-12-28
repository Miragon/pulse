/**
 * The view opened where feeds and tools answer (`edgeView` of lib/engine/floor.ts): an answer whose
 * builder opens none and names its own time names its oldest read, on either dialect, and all a feed
 * or a tool reads goes through one runtime of the engine.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import type { ToolConfig } from "@miragon/pulse-widget-shell/server"
import { floor, type FloorReading } from "../lib/engine/floor.js"
import { at, camunda7, clusterOver, instant, T0 } from "../lib/engine/floor.test-support.js"
import { dropAfterWrite, engineClientKey } from "../lib/engine/per-engine.js"
import {
  type ContractRuntime,
  createEngineRegistry,
  type EngineRegistry,
  type ResolvedEngine,
  resolveRuntimeEngine,
  type RuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { partOf } from "../lib/engine/runtime-parts.js"
import { withServedEngines } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { contractFeed, dataFeed } from "./feeds.js"
import { readScreenForm } from "./json-forms.js"
import { routeFeed } from "./route-feeds.js"

const CTX = { healthThresholds: DEFAULT_VERDICT_THRESHOLDS }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("a builder that names its own time", () => {
  const kept = floor(({ sentAt }: FloorReading) => Promise.resolve(sentAt.getTime()))
  /** A builder that opens no view and forgets how old the rows it took are. */
  const forgets = async (_: object, engine: RuntimeEngine) => ({
    readAt: await kept(engine),
    asOf: new Date().toISOString(),
  })
  const nested = () => Promise.resolve({ data: { fetchedAt: new Date() } })
  const about = { name: "x_data", title: "x", description: "x", shape: {} }
  const dialects = ["c7", "c8"] as const
  const route = routeFeed({ ...about, dialects, c7: forgets, contract: forgets })
  const screen = contractFeed({ ...about, dialects, engines: "contract", read: forgets })
  const ofC7 = dataFeed({ ...about, dialects: ["c7"], read: forgets })
  const shop = camunda7() as ResolvedEngine
  const cluster = clusterOver().engine

  it.each([
    ["a feed of Camunda 7 alone", () => ofC7.read({}, shop, CTX), shop],
    ["a route's of Camunda 7", () => route.read({}, shop, CTX), shop],
    ["a route's of a cluster", () => route.read({}, cluster, CTX), cluster],
    ["a screen's", () => screen.read({}, cluster, CTX), cluster],
  ])("names its oldest read in the answer of %s", async (_feed, answer, engine) => {
    at(0)
    dropAfterWrite("client" in engine ? engineClientKey(engine.client) : engine.backend)
    await kept(engine)
    at(20)

    expect(await answer()).toEqual({ readAt: T0, asOf: instant(0).toISOString() })
  })

  it("names it in a tool's too, all of it read through one runtime", async () => {
    const runtime = vi.fn(() => ({ describeEngine: () => Promise.resolve({}) }))
    const registry = createEngineRegistry(
      [{ id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" }],
      () => expect.fail("no Camunda 7 client"),
      { contractRuntime: () => runtime as unknown as ContractRuntime },
    )
    const tools: ToolConfig<EngineRegistry>[] = []
    withServedEngines(
      (tool) => tools.push(tool as never),
      registry,
    )({
      name: "engine_forgets",
      category: "test",
      description: "x",
      annotations: { readOnlyHint: true },
      dialects,
      inputSchema: engineParamShape,
      handler: async (reg, args, call) => {
        const engine = resolveRuntimeEngine(args.engine, reg, call)
        await Promise.all([partOf(engine).describeEngine(), partOf(engine).describeEngine()])
        return forgets({}, engine)
      },
    })
    await kept(resolveRuntimeEngine("c8", registry))
    at(20)

    expect(await tools[0]?.handler(registry, {})).toEqual({
      readAt: T0,
      asOf: instant(0).toISOString(),
    })
    expect(runtime).toHaveBeenCalledTimes(1)
  })

  it("does not compile below its answer's top, where a feed moves none", () => {
    // @ts-expect-error a feed of Camunda 7 alone
    dataFeed({ ...about, dialects: ["c7"], read: nested })
    // @ts-expect-error a screen's
    contractFeed({ ...about, dialects, engines: "contract", read: nested })
    // @ts-expect-error a route's, of either dialect
    expect(routeFeed({ ...about, dialects, c7: nested, contract: forgets }).name).toBe(about.name)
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
