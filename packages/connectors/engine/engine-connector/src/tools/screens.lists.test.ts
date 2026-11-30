/**
 * The model's instance list without a version and the lists' filters (#767, slice A3):
 * `engine_get_screen` with `screen` `instances` and no `processDefinitionId` lists the whole
 * engine, no version of its own and each row naming its version, the counts the engine's; the
 * element, the business key and the cursor reach the engine as the instance list feed sends them;
 * `find` searches as the search's feed does. Over the kit's fake engine on a Camunda 8 profile,
 * the runtime handed in as the engine contract's (the recorded wires of both dialects are
 * screens.lists.numbers.test.ts's); a version's list on a Camunda 7 profile, whose version ids and
 * offsets the kit's world names, its history's gap not read (instance-list-form.test.ts).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { InstanceFilter, PageRequest, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type {
  EngineInstanceListData,
  FindScreenData,
  InstanceListData,
} from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { feedPayload } from "./test-support/feed-payload.js"
import type * as StatisticsFloor from "../data/statistics-floor.js"
import {
  ENGINE_INSTANCE_LIST_FORM,
  FIND_FORM,
  INSTANCE_LIST_FORM,
} from "./test-support/screen-forms.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

vi.mock("../data/statistics-floor.js", async (importOriginal) => ({
  ...(await importOriginal<typeof StatisticsFloor>()),
  readStatistics: () => Promise.reject(new Error("no statistics in this test")),
}))

afterEach(() => {
  runtime.current = {}
})

/** What the tool asked the engine: each search with its page, each count. */
interface Asked {
  readonly searches: (readonly [InstanceFilter, PageRequest])[]
  readonly counts: InstanceFilter[]
}

/** The profiles of a cluster and of a Camunda 7 engine the kit's world stands in for. */
const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** The server over the kit's world on `profile`, what it asks and its screens. */
function server(profile: keyof typeof PROFILES = "cluster") {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const asked: Asked = { searches: [], counts: [] }
  runtime.current = new PatchedRuntime(engine, {
    searchInstances: (filter, page) => {
      asked.searches.push([filter, page])
      return engine.searchInstances(filter, page)
    },
    countInstances: (filter) => {
      asked.counts.push(filter)
      return engine.countInstances(filter)
    },
  })
  const profiles = { [profile]: PROFILES[profile] }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const screen = async (args: Record<string, unknown>): Promise<ScreenFormData> => {
    const tool = recording.tool("engine_get_screen")
    return feedPayload<ScreenFormData>(
      await tool.call((tool.config.inputSchema as z.ZodObject).parse(args)),
    )
  }
  const form = async (args: Record<string, unknown>) => {
    const result = await screen({ screen: "instances", ...args })
    if (result.screen !== "instances") throw new Error(`not an instance list: ${result.screen}`)
    return result.data
  }
  const list = async (args: Record<string, unknown>): Promise<EngineInstanceListData> =>
    ENGINE_INSTANCE_LIST_FORM.parse(await form(args))
  const version = async (args: Record<string, unknown>): Promise<InstanceListData> =>
    INSTANCE_LIST_FORM.parse(await form(args))
  return { asked, screen, list, version }
}

/** A row as its figures: its process and version, its business key, its state and incident. */
const figuresOf = (data: EngineInstanceListData) =>
  data.rows
    .map(({ definition, businessKey, state, hasIncident }) => [
      definition.bpmnProcessId,
      definition.version,
      businessKey ?? null,
      state,
      hasIncident,
    ])
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)))

describe("engine_get_screen's instance list without a version", () => {
  it("lists the whole engine: no version of its own, each row its version, the engine's counts", async () => {
    const { asked, list } = server()

    const data = await list({ scope: "all" })

    expect(asked.searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(data).not.toHaveProperty("definitionId")
    expect(data.counts).toStrictEqual({ running: 5, withIncident: 3, ended: 1, all: 6 })
    expect(figuresOf(data)).toStrictEqual([
      ["pulse-dispatch", 1, "DSP-3001", "running", true],
      ["pulse-label", 1, null, "running", true],
      ["pulse-order", 1, "ORD-1001", "running", false],
      ["pulse-order", 1, "ORD-1002", "running", true],
      ["pulse-order", 1, "ORD-1003", "completed", false],
      ["pulse-order", 2, "ORD-2001", "running", false],
    ])
  })

  it("lists the instances at an element across every process and version", async () => {
    const { asked, list } = server()

    const data = await list({ scope: "running", activityId: "Activity_ReviewOrder" })

    expect(asked.searches).toStrictEqual([
      [{ lifecycle: "running", activeElementId: "Activity_ReviewOrder" }, { limit: 50 }],
    ])
    expect(figuresOf(data)).toStrictEqual([
      ["pulse-order", 1, "ORD-1001", "running", false],
      ["pulse-order", 2, "ORD-2001", "running", false],
    ])
  })

  it("lists the instance with an exact business key, wherever it runs", async () => {
    const { asked, list } = server()

    const data = await list({ scope: "all", businessKey: "ORD-1002" })

    expect(asked.searches).toStrictEqual([[{ businessKey: "ORD-1002" }, { limit: 50 }]])
    expect(figuresOf(data)).toStrictEqual([["pulse-order", 1, "ORD-1002", "running", true]])
  })
})

describe("engine_get_screen's instance list of a version", () => {
  it("names the version and no row's, and reads a later page by its cursor without the counts", async () => {
    const { asked, version } = server("c7")

    const first = await version({ scope: "all", processDefinitionId: "pulse-order:1" })
    const later = await version({ scope: "all", processDefinitionId: "pulse-order:1", after: "2" })

    expect(first.definitionId).toBe("pulse-order:1")
    expect(first.rows.every((row) => !("definition" in row))).toBe(true)
    expect(asked.searches.at(-1)).toStrictEqual([
      { definitionId: "pulse-order:1" },
      { limit: 50, after: "2" },
    ])
    expect(later).toMatchObject({ definitionId: "pulse-order:1", counts: null })
    expect(later.rows).toHaveLength(1)
  })
})

describe("engine_get_screen's search", () => {
  it("finds the instance with a business key as the search's feed does", async () => {
    const { screen } = server()

    const result = await screen({ screen: "find", text: "ORD-1003" })

    expect(result.screen).toBe("find")
    const data: FindScreenData = FIND_FORM.parse(result.data)
    expect(data.hits.map(({ businessKey, state }) => [businessKey, state])).toStrictEqual([
      ["ORD-1003", "completed"],
    ])
    expect(data.historyGap).toBeNull()
  })
})
