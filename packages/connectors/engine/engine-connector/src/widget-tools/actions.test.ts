import { afterEach, describe, expect, it, vi } from "vitest"
import { feedPayload } from "../tools/test-support/feed-payload.js"
import { appOnly } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import type { EngineRegistry } from "../lib/engine/resolve-engine.js"
import { resolveEngineToolset, type EngineToolset } from "../lib/mcp/toolsets.js"
import { ENGINE_WIDGET_ACTIONS, ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import { registerWidgetActionsFeed } from "./actions.js"

afterEach(() => {
  vi.restoreAllMocks()
})

/** A registry of one engine of `dialect`: only its backend's dialect and write gate are read. */
const registryOf = (dialect: "c7" | "c8") =>
  ({
    engines: [],
    backends: new Map([["a", { dialect, readOnly: dialect === "c8" }]]),
  }) as unknown as EngineRegistry

/** Engines by id, each its dialect and whether its profile takes writes. */
const registryOver = (backends: Record<string, { dialect: "c7" | "c8"; readOnly: boolean }>) =>
  ({ engines: [], backends: new Map(Object.entries(backends)) }) as unknown as EngineRegistry

function recordFeed(
  toolset: EngineToolset,
  registered: ReadonlySet<string> = new Set(ENGINE_WIDGET_ACTIONS),
  registry = registryOf("c7"),
) {
  const recording = recordingModuleServer()
  registerWidgetActionsFeed({
    server: recording.server,
    registry,
    healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    toolset,
    registered,
  })
  return recording
}

function registerFeed(toolset: EngineToolset, registered?: ReadonlySet<string>) {
  const recording = recordFeed(toolset, registered)
  expect(recording.tools.size).toBe(1)
  const [feed] = recording.tools.values()
  return feed
}

async function allowedActionsFor(
  toolset: EngineToolset,
  registered?: ReadonlySet<string>,
): Promise<unknown> {
  const result = await registerFeed(toolset, registered).call({})
  return feedPayload(result).allowedActions
}

describe("engine_widget_actions_data", () => {
  it("is an app-only feed with no view binding", () => {
    const { name, config } = registerFeed("operations")
    expect(name).toBe(ENGINE_WIDGET_ACTIONS_DATA)
    expect(config._meta).toEqual(appOnly._meta)
    expect(config._meta?.ui).not.toHaveProperty("resourceUri")
  })

  it("allows every widget action only under an explicit admin", async () => {
    expect(await allowedActionsFor("admin")).toEqual([...ENGINE_WIDGET_ACTIONS])
  })

  it("a missing toolset, resolved like the plugin does, allows none (read-only floor)", async () => {
    expect(await allowedActionsFor(resolveEngineToolset(undefined))).toEqual([])
  })

  it("allows none in read-only", async () => {
    expect(await allowedActionsFor("read-only")).toEqual([])
  })

  // A write the registrar left out (no writable engine it serves) offers no button.
  it("names only the writes the registrar registered", async () => {
    const registered = new Set(["engine_resolve_incident", "engine_delete_process_instance"])
    expect(await allowedActionsFor("operations", registered)).toEqual(["engine_resolve_incident"])
    expect(await allowedActionsFor("operations", new Set())).toEqual([])
  })

  // Its mark: a server of read-only clusters alone, whose views offer no write, registers it not.
  it("is not registered beside read-only clusters alone", () => {
    expect(recordFeed("admin", undefined, registryOf("c8")).tools.size).toBe(0)
  })

  // #842 S6: a cluster that takes writes answers it, and only the contract's writes run there,
  // the retry and the variable change (#842 S9).
  it("answers beside a cluster that takes writes, its Camunda 7 writes unserved there", async () => {
    const registry = registryOver({
      prod: { dialect: "c7", readOnly: false },
      orders: { dialect: "c8", readOnly: false },
      billing: { dialect: "c8", readOnly: true },
    })
    const alone = registryOver({ orders: { dialect: "c8", readOnly: false } })
    expect(recordFeed("admin", undefined, alone).tools.size).toBe(1)
    const [feed] = recordFeed("operations", undefined, registry).tools.values()
    const payload = feedPayload(await feed.call({}))
    expect(payload.allowedActions).toContain("engine_retry_incident")
    expect(payload.readOnlyEngines).toEqual(["billing"])
    const unserved = payload.unservedEngines as Record<string, string[]>
    expect(unserved).not.toHaveProperty("engine_retry_incident")
    expect(unserved).not.toHaveProperty("engine_change_variable")
    expect(unserved.engine_set_job_retries).toEqual(["orders"])
    expect(unserved.engine_set_process_instance_variable).toEqual(["orders"])
    expect(Object.keys(unserved)).toHaveLength((payload.allowedActions as string[]).length - 2)
    // The incident types its retry takes, by c8-core's rule: a job's without retries alone.
    expect(payload.clusterRetryTypes).toEqual([
      "AD_HOC_SUB_PROCESS_NO_RETRIES",
      "EXECUTION_LISTENER_NO_RETRIES",
      "JOB_NO_RETRIES",
      "TASK_LISTENER_NO_RETRIES",
    ])
  })

  // Only beside a cluster the retry runs on: a Camunda 7 engine's and a read-only toolset's none.
  it("names the types a cluster's retry takes only where it runs on one", async () => {
    const cluster = registryOver({ orders: { dialect: "c8", readOnly: false } })
    for (const [toolset, registry] of [
      ["admin", registryOf("c7")],
      ["read-only", cluster],
    ] as const) {
      const [feed] = recordFeed(toolset, undefined, registry).tools.values()
      expect(feedPayload(await feed.call({}))).not.toHaveProperty("clusterRetryTypes")
    }
  })

  it("keeps the admin-only suspend/cancel out of operations", async () => {
    const allowed = await allowedActionsFor("operations")
    expect(allowed).toContain("engine_resolve_incident")
    expect(allowed).not.toContain("engine_set_process_instance_suspension")
    expect(allowed).not.toContain("engine_delete_process_instance")
  })
})
