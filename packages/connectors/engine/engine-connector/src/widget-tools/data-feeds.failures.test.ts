import { describe, expect, it, vi } from "vitest"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { type ProcessRuntime, RuntimeError } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type * as ProcessIncidents from "../data/process-incidents-data.js"
import { SCREEN_FEEDS } from "../data/screen-feeds.js"
import { createEngineRegistry } from "../lib/engine/resolve-engine.js"
import { createPlugin, type EnginePluginConfig } from "../plugin.js"
import { providerForEntry } from "../providers/index.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_PROCESS_INCIDENTS_DATA,
  ENGINE_SCREEN_FIND_DATA,
  ENGINE_SCREEN_INCIDENT_TEXT_DATA,
  ENGINE_SCREEN_INCIDENTS_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_JOBS_DATA,
  ENGINE_SCREEN_TASKS_DATA,
  ENGINE_SCREEN_CAUSES_DATA,
  ENGINE_SCREEN_INSTANCES_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VARIABLE_NAMES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
} from "../tool-names.js"

/**
 * How a registered feed says a failed read (#767, slice C1), held where the model and a page read
 * it, never on a feed's own read alone: each feed's read words its failure itself, so the
 * registration adds no words of its own. A route's feed (`routeFeed`) and the cockpit's start
 * over it say a Camunda 7 builder's failure as it threw it, as before the routes read a runtime
 * engine; a screen feed (`contractFeed`) says the contract's failure as its code and the hint after
 * its message.
 */

const processIncidents = vi.hoisted(() => vi.fn())
vi.mock("../data/process-incidents-data.js", async (importOriginal) => ({
  ...(await importOriginal<typeof ProcessIncidents>()),
  buildProcessIncidentsData: processIncidents,
}))

/** A Camunda 7 read that failed as `C7Runtime` throws one: no hint, its failure no code. */
const C7_FAILURE = new RuntimeError(
  "engineFailure",
  "[500] The element statistics of invoice:3 failed (engine shop)",
)

/** A cluster's refusal, the hint with it, as the XML feed's test plants it too. */
const REFUSAL = new RuntimeError("misconfigured", "[404 NOT_FOUND] No such path (engine c8)", {
  hint: "The url must end in /v2.",
})

/** Every read of the engine contract. */
const READS = [
  "describeEngine",
  "listDefinitions",
  "listVersions",
  "getDiagramXml",
  "getElementStatistics",
  "getCalledProcesses",
  "searchInstances",
  "countInstances",
  "listVariableNames",
  "getInstanceDetail",
  "getInstanceVariables",
  "searchIncidents",
  "countIncidents",
  "getIncident",
  "getIncidentDetails",
  "searchJobs",
  "countJobs",
  "searchOpenTasks",
  "countOpenTasks",
  "getBulkOperation",
  "getBulkFailures",
] as const satisfies ReadonlyArray<keyof ProcessRuntime>

/** A cluster whose every read fails with the refusal. */
function refusingRuntime(): ProcessRuntime {
  const patch = Object.fromEntries(READS.map((read) => [read, () => Promise.reject(REFUSAL)]))
  return new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), patch)
}

/** A screen feed's arguments; a new feed fails here until it names its own. */
const KEY = "2251799813685249"
const SCREEN_ARGS: Readonly<Record<string, Record<string, unknown>>> = {
  [ENGINE_SCREEN_PROCESSES_DATA]: {},
  [ENGINE_SCREEN_PROCESS_DATA]: { process: "invoice" },
  [ENGINE_SCREEN_INSTANCES_DATA]: { definitionId: KEY, scope: "running" },
  [ENGINE_SCREEN_VARIABLE_NAMES_DATA]: { definitionId: KEY },
  [ENGINE_SCREEN_INSTANCE_DATA]: { instance: KEY },
  [ENGINE_SCREEN_INCIDENT_TEXT_DATA]: { incident: KEY },
  [ENGINE_SCREEN_FIND_DATA]: { text: KEY },
  [ENGINE_SCREEN_INCIDENTS_DATA]: {},
  [ENGINE_SCREEN_JOBS_DATA]: {},
  [ENGINE_SCREEN_TASKS_DATA]: {},
  [ENGINE_SCREEN_CAUSES_DATA]: {},
  [ENGINE_SCREEN_VERDICT_DATA]: {},
}

/** The module over the Camunda 7 engine `shop`, which nothing answers, and the cluster `c8`. */
function boot() {
  const config: EnginePluginConfig = {
    engines: [
      { id: "shop", baseUrl: "http://shop.invalid/engine-rest" },
      { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" },
    ],
    toolset: "operations",
  }
  const registry = createEngineRegistry(
    config.engines,
    (e) => providerForEntry(e).createClient(e, { type: "none" }),
    { contractRuntime: () => refusingRuntime },
  )
  const recording = recordingModuleServer()
  createPlugin(config, registry).register(recording.server)
  return async (name: string, args: Record<string, unknown>) => {
    const result = await recording.tool(name).call(args)
    expect(result.isError, name).toBe(true)
    return result.content.map((part) => ("text" in part ? part.text : "")).join("")
  }
}

describe("a registered feed's failed read", () => {
  it("a route's feed and the cockpit's start over it say a Camunda 7 builder's failure as it threw it", async () => {
    processIncidents.mockRejectedValue(C7_FAILURE)
    const text = boot()
    const target = { engine: "shop", processDefinitionKey: "invoice" }
    expect(await text(ENGINE_PROCESS_INCIDENTS_DATA, target)).toBe(C7_FAILURE.message)
    expect(await text(ENGINE_OPEN_COCKPIT, { ...target, view: "process-detail" })).toBe(
      C7_FAILURE.message,
    )
    expect(processIncidents).toHaveBeenCalledTimes(2)
  })

  // A route's feed that reads a cluster (#767 C2), and the cockpit's start over it, say a failure
  // as the screen feeds do: the chat's view and the page's refresh word it alike.
  it.each([
    [ENGINE_COCKPIT_OVERVIEW_DATA, {}],
    [ENGINE_HEALTH_DATA, {}],
    [ENGINE_INCIDENTS_DATA, {}],
    [ENGINE_OPEN_COCKPIT, { view: "overview" }],
    [ENGINE_OPEN_COCKPIT, { view: "incidents" }],
  ] as const)(
    "%s on a cluster says the contract's failure as its code and the hint after its message (%j)",
    async (name, args) => {
      expect(await boot()(name, { engine: "c8", ...args })).toBe(
        "[misconfigured] [404 NOT_FOUND] No such path (engine c8) The url must end in /v2.",
      )
    },
  )

  it.each(SCREEN_FEEDS.map(({ name }) => [name] as const))(
    "%s says the contract's failure as its code and the hint after its message",
    async (name) => {
      const args = SCREEN_ARGS[name]
      if (args === undefined) throw new Error(`${name} names no arguments here`)
      expect(await boot()(name, { engine: "c8", ...args })).toBe(
        "[misconfigured] [404 NOT_FOUND] No such path (engine c8) The url must end in /v2.",
      )
    },
  )
})
