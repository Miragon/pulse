/**
 * A Camunda 8 cluster under a write's mark (S1 of #842, owner decisions W3 and W5): a cluster's
 * profile is read-only unless it says `"readOnly": false`, and even then only a server with OAuth
 * lets a write reach it, its connection writing as its backend does. A read-only cluster refuses a
 * write of its dialect with ENGINE_READ_ONLY, saying why, never ENGINE_DIALECT_NOT_SERVED, which
 * stays for a Camunda 7 write; a write of its dialect offers it in its enum all the same, so a call
 * naming it hears why (owner decision 2026-12-09). After a write that answered, or whose outcome is
 * unknown, the cluster's floors go for every caller. The marks here are the tests' own.
 */
import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import type { Client } from "@miragon/pulse-c7-client"
import { C8WriteError } from "@miragon/pulse-c8-core"
import { HttpFailure } from "@miragon/pulse-http"
import { TokenFailure } from "@miragon/pulse-http/oauth"
import {
  runWithMcpRequestInfo,
  type ToolConfig,
  type ToolRegistrar,
} from "@miragon/pulse-widget-shell/server"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { createOwnerCache, dropAfterWrite, engineClientKey } from "./per-engine.js"
import { clusterWriteError } from "./runtime-errors.js"
import {
  createEngineRegistry,
  EngineDialectNotServedError,
  EngineReadOnlyError,
  type EngineRegistry,
} from "./resolve-engine.js"
import {
  engineServing,
  type EngineToolConfig,
  offeredEngineIds,
  servedEngineIds,
  withServedEngines,
} from "./served-engines.js"
import { engineParamShape } from "./with-engine.js"

const client = (e: { id: string }) => ({ __engine: e.id }) as unknown as Client

const EVERY_WRITE = { dialects: ["c7", "c8"], write: true } as const
const C7_WRITE = { dialects: ["c7"], write: true } as const

/**
 * A Camunda 7 engine and three clusters: one whose profile leaves readOnly out, one that says
 * false, one that says true; each cluster's connection settings noted.
 */
function clusters(authenticated: boolean) {
  const connections = new Map<string, { readOnly: boolean }>()
  const registry = createEngineRegistry(
    [
      { id: "c7", baseUrl: "http://c7/engine-rest" },
      { id: "plain", baseUrl: "https://plain.example/v2", flavor: "camunda8" },
      { id: "open", baseUrl: "https://open.example/v2", flavor: "camunda8", readOnly: false },
      { id: "shut", baseUrl: "https://shut.example/v2", flavor: "camunda8", readOnly: true },
    ],
    client,
    {
      authenticated,
      contractRuntime: (engine, settings) => {
        connections.set(engine.id, settings)
        return () => new FakeEngine(FakeWorld.seed().state)
      },
    },
  )
  return { registry, connections }
}

const refusal = (engineId: string, because: string) =>
  `Engine "${engineId}" is read-only on this server: ${because}, so no tool writes to it. Nothing was sent.`
const LEFT_OUT = 'its profile is a Camunda 8 one, read-only unless it says "readOnly": false'
const NO_OAUTH =
  "this server has no OAuth, and a Camunda 8 cluster takes writes only from callers who sign in"
const SET = "its profile sets readOnly"

describe("a cluster under a write of its dialect", () => {
  it.each([true, false])(
    "refuses one whose profile leaves readOnly out, or says true, with ENGINE_READ_ONLY (OAuth %s)",
    (authenticated) => {
      const { registry } = clusters(authenticated)
      expect(() => engineServing("plain", registry, EVERY_WRITE)).toThrow(
        new EngineReadOnlyError("plain", "clusterDefault"),
      )
      expect(() => engineServing("plain", registry, EVERY_WRITE)).toThrow(
        refusal("plain", LEFT_OUT),
      )
      expect(() => engineServing("shut", registry, EVERY_WRITE)).toThrow(refusal("shut", SET))
    },
  )

  it("keeps one whose profile says false read-only on a server without OAuth, and says why", () => {
    const { registry, connections } = clusters(false)
    expect(() => engineServing("open", registry, EVERY_WRITE)).toThrow(EngineReadOnlyError)
    expect(() => engineServing("open", registry, EVERY_WRITE)).toThrow(refusal("open", NO_OAUTH))
    expect(servedEngineIds(registry, EVERY_WRITE)).toEqual(["c7"])
    expect(offeredEngineIds(registry, EVERY_WRITE)).toEqual(["c7", "plain", "open", "shut"])
    expect(Object.fromEntries(connections)).toEqual({
      plain: { readOnly: true },
      open: { readOnly: true },
      shut: { readOnly: true },
    })
  })

  it("serves one whose profile says false on a server with OAuth, its connection writing", () => {
    const { registry, connections } = clusters(true)
    expect(engineServing("open", registry, EVERY_WRITE)).toBe("open")
    expect(servedEngineIds(registry, EVERY_WRITE)).toEqual(["c7", "open"])
    expect(offeredEngineIds(registry, EVERY_WRITE)).toEqual(["c7", "plain", "open", "shut"])
    expect(registry.backends.get("open")).toMatchObject({ readOnly: false })
    expect(registry.backends.get("open")).not.toHaveProperty("readOnlyReason")
    expect(Object.fromEntries(connections)).toEqual({
      plain: { readOnly: true },
      open: { readOnly: false },
      shut: { readOnly: true },
    })
  })

  it("leaves a Camunda 7 write refusing any cluster as another dialect's, a writable one too", () => {
    const { registry } = clusters(true)
    for (const engineId of ["plain", "open", "shut"]) {
      expect(() => engineServing(engineId, registry, C7_WRITE)).toThrow(EngineDialectNotServedError)
    }
    expect(servedEngineIds(registry, C7_WRITE)).toEqual(["c7"])
    expect(offeredEngineIds(registry, C7_WRITE)).toEqual(["c7"])
  })
})

describe("after a write on a cluster", () => {
  function registerOn(registry: EngineRegistry, ...tools: EngineToolConfig[]) {
    const recorded = new Map<string, ToolConfig<EngineRegistry>>()
    const record = (config: ToolConfig<EngineRegistry>) => {
      recorded.set(config.name, config)
    }
    const register = withServedEngines(record as ToolRegistrar<EngineRegistry>, registry)
    for (const tool of tools) register(tool)
    return recorded
  }

  const tool = (name: string, readOnlyHint: boolean): EngineToolConfig => ({
    name,
    description: name,
    annotations: readOnlyHint ? { readOnlyHint } : { destructiveHint: false },
    dialects: ["c7", "c8"],
    inputSchema: { ...engineParamShape },
    handler: () => Promise.resolve("ran"),
  })

  const floorAWriteDrops = () =>
    createOwnerCache<number>({ maxEntries: 8, maxCallers: 1, shared: true, dropOnWrite: true })

  it("drops the cluster's floors for every caller, and keeps them after a read and elsewhere", async () => {
    const { registry } = clusters(true)
    const cluster = registry.backends.get("open")
    const c7 = registry.backends.get("c7")
    if (cluster === undefined || c7?.dialect !== "c7") throw new Error("no such engines")
    const floor = floorAWriteDrops()
    const reads = { cluster: 0, c7: 0 }
    const count = () => floor(cluster, "counts", () => Promise.resolve(++reads.cluster))
    const counted = () =>
      floor(engineClientKey(c7.client), "counts", () => Promise.resolve(++reads.c7))
    const tools = registerOn(registry, tool("any_read", true), tool("any_write", false))
    const call = (name: string) => tools.get(name)?.handler(registry, { engine: "open" })

    await Promise.all([count(), counted()])
    await call("any_read")
    await Promise.all([count(), counted()])
    expect(reads).toEqual({ cluster: 1, c7: 1 })

    await call("any_write")
    await Promise.all([count(), counted()])
    expect(reads).toEqual({ cluster: 2, c7: 1 })
  })

  /** The token request that got no answer, whose own outcome is unknown, before any write left. */
  const noToken = new TokenFailure(
    "timeout",
    {},
    new HttpFailure("deadline", { method: "POST", target: "", limit: 300, mayHaveApplied: true }),
  )

  it.each([
    ["drops the floors after one that may have applied", true, new Error("504"), 2],
    ["keeps them after one that applied nothing", false, new Error("409"), 1],
    ["keeps them after one that never got its token", false, noToken, 1],
  ])("%s, and fails as the write did", async (_, mayHaveApplied, cause, readsAfter) => {
    const { registry } = clusters(true)
    const cluster = registry.backends.get("open")
    if (cluster === undefined) throw new Error("no such cluster")
    const floor = floorAWriteDrops()
    let reads = 0
    const count = () => floor(cluster, "counts", () => Promise.resolve(++reads))
    // As a cluster's write tool throws it: c8-core's error is the cause of the tool's.
    const failure = clusterWriteError(
      new C8WriteError("unreachable", "no answer", { mayHaveApplied, cause }),
    )
    const tools = registerOn(registry, {
      ...tool("any_write", false),
      handler: () => Promise.reject(failure as Error),
    })

    await count()
    await expect(tools.get("any_write")?.handler(registry, { engine: "open" })).rejects.toBe(
      failure,
    )
    await count()
    expect(reads).toBe(readsAfter)
  })

  it("takes a call for under way from its handler's start, not from its first read", async () => {
    const { registry } = clusters(true)
    const cluster = registry.backends.get("open")
    if (cluster === undefined) throw new Error("no such cluster")
    const floor = floorAWriteDrops()
    let reads = 0
    const meanwhile = vi.fn()
    const read = {
      ...tool("any_read", true),
      handler: async () => {
        meanwhile()
        return String(await floor(cluster, "counts", () => Promise.resolve(++reads)))
      },
    }
    const tools = registerOn(registry, read)
    const call = () =>
      runWithMcpRequestInfo({}, () => tools.get("any_read")?.handler(registry, { engine: "open" }))

    meanwhile.mockImplementationOnce(() => dropAfterWrite(cluster))
    expect(await call()).toBe("1")
    expect(await call()).toBe("2")
    expect(await call()).toBe("2")
  })

  it("refuses a write to a read-only cluster its enum offers before its handler, dropping nothing", async () => {
    const { registry } = clusters(false)
    const handler = vi.fn(() => Promise.resolve("ran"))
    const tools = registerOn(registry, { ...tool("any_write", false), handler })
    const input = z.object(tools.get("any_write")?.inputSchema ?? {})
    const run = tools.get("any_write")?.handler(registry, input.parse({ engine: "open" }))
    await expect(run).rejects.toThrow(refusal("open", NO_OAUTH))
    expect(handler).not.toHaveBeenCalled()
    expect(z.toJSONSchema(tools.get("any_write")?.inputSchema?.engine as z.ZodType)).toMatchObject({
      enum: ["c7", "plain", "open", "shut"],
    })
  })
})
