/**
 * The model's instance list by variable conditions (#980): `engine_get_screen` with `screen`
 * `instances` takes the instance list feed's `variables` and hands them to the engine contract as
 * the feed does, for a version, for a process across its versions and, on a cluster, for the whole
 * engine; a value without `as` names its type, `as` names another. Its schema refuses what the
 * feed's refuses (more than five conditions, a value that does not read as its type). Over the kit's
 * fake engine, the runtime handed in as the engine contract's, on a cluster's profile and on a
 * Camunda 7 profile (whose version ids the kit's world names); what each dialect refuses before it
 * reads is screens.variables.refusals.test.ts's, Camunda 7's count and turn on its wire
 * screens.variables.c7.wire.test.ts's.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { InstanceFilter, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { EngineInstanceListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { feedPayload } from "./test-support/feed-payload.js"
import type * as StatisticsFloor from "../data/statistics-floor.js"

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

const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** The server over the kit's world on `profile`, the filters it searched by and its lists. */
function server(profile: keyof typeof PROFILES) {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const searched: InstanceFilter[] = []
  runtime.current = new PatchedRuntime(engine, {
    searchInstances: (filter, page) => {
      searched.push(filter)
      return engine.searchInstances(filter, page)
    },
  })
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(
      engineModule.configFromEnv({
        ENGINES_JSON: JSON.stringify({ profiles: { [profile]: PROFILES[profile] } }),
      }),
    )
    .register(recording.server)
  const schema = recording.tool("engine_get_screen").config.inputSchema as z.ZodObject
  const list = async (args: Record<string, unknown>) => {
    const tool = recording.tool("engine_get_screen")
    const result = feedPayload<ScreenFormData>(
      await tool.call(schema.parse({ screen: "instances", scope: "all", ...args })),
    )
    if (result.screen !== "instances") throw new Error(`not an instance list: ${result.screen}`)
    return result.data as EngineInstanceListData
  }
  return { searched, list, schema }
}

const keysOf = (data: EngineInstanceListData) =>
  data.rows.map((row) => row.businessKey ?? null).sort()

const REVIEW = [{ name: "route", operator: "equals", value: "review" }]

const BY_REVIEW = [{ name: "route", operator: "equals", valueJson: '"review"' }]

describe("engine_get_screen's instance list by variable conditions", () => {
  it("lists the whole engine's instances where every condition holds, on a cluster", async () => {
    const { searched, list } = server("cluster")

    const data = await list({ variables: REVIEW })

    expect(searched).toStrictEqual([{ variables: BY_REVIEW }])
    expect(keysOf(data)).toStrictEqual(["ORD-1001", "ORD-2001"])
    expect(data.counts).toMatchObject({ running: 2, ended: 0, all: 2 })
  })

  it("lists a process's instances across its versions where every condition holds", async () => {
    for (const profile of ["cluster", "c7"] as const) {
      const { searched, list } = server(profile)

      const data = await list({ processDefinitionKey: "pulse-order", variables: REVIEW })

      expect(searched.at(-1), profile).toStrictEqual({
        bpmnProcessId: "pulse-order",
        tenantId: null,
        variables: BY_REVIEW,
      })
      expect(keysOf(data), profile).toStrictEqual(["ORD-1001", "ORD-2001"])
    }
  })

  it("lists a version's instances where every condition holds, a pattern and a number among them", async () => {
    const { searched, list } = server("c7")

    const data = await list({
      processDefinitionId: "pulse-order:1",
      variables: [
        { name: "route", operator: "like", value: "ch*" },
        { name: "amount", operator: "equals", value: "42" },
      ],
    })

    expect(searched).toStrictEqual([
      {
        definitionId: "pulse-order:1",
        variables: [
          { name: "route", operator: "like", pattern: "ch*" },
          { name: "amount", operator: "equals", valueJson: "42" },
        ],
      },
    ])
    expect(keysOf(data)).toStrictEqual(["ORD-1002"])
  })

  it("compares a value as the type it names, or as as names another", async () => {
    const { searched, list } = server("cluster")

    const asNumber = await list({
      variables: [{ name: "amount", operator: "equals", value: "42" }],
    })
    const asText = await list({
      variables: [{ name: "amount", operator: "equals", value: "42", as: "text" }],
    })

    expect(searched.map((filter) => filter.variables)).toStrictEqual([
      [{ name: "amount", operator: "equals", valueJson: "42" }],
      [{ name: "amount", operator: "equals", valueJson: '"42"' }],
    ])
    expect(keysOf(asNumber)).toStrictEqual(["ORD-1002"])
    expect(keysOf(asText)).toStrictEqual([])
  })

  it("sends no condition for a list without variables, or with none", async () => {
    const { searched, list } = server("cluster")

    await list({})
    await list({ variables: [] })

    expect(searched).toStrictEqual([{}, {}])
  })
})

describe("what the instance list's schema refuses of its variable conditions", () => {
  const condition = { name: "route", operator: "equals", value: "review" }
  it.each([
    ["six conditions", Array.from({ length: 6 }, () => condition)],
    [
      "a number that reads as none",
      [{ name: "amount", operator: "equals", value: "4x", as: "number" }],
    ],
    ["an ordering by no number", [{ name: "amount", operator: "greaterThan", value: "much" }]],
    [
      "a boolean that reads as none",
      [{ name: "ok", operator: "equals", value: "yes", as: "boolean" }],
    ],
    [
      "a date without its offset",
      [{ name: "dueAt", operator: "lessThan", value: "2026-03-15T10:00", as: "date" }],
    ],
    ["an operator it does not know", [{ name: "route", operator: "in", value: "review" }]],
    ["a key it does not know", [{ ...condition, type: "text" }]],
    ["a value that is no text", [{ name: "amount", operator: "equals", value: 42 }]],
  ])("%s", (_name, variables) => {
    const { schema } = server("cluster")

    expect(schema.safeParse({ screen: "instances", scope: "all", variables }).success).toBe(false)
  })

  it("takes five conditions", () => {
    const { schema } = server("cluster")
    const variables = Array.from({ length: 5 }, () => REVIEW[0])

    expect(schema.safeParse({ screen: "instances", scope: "all", variables }).success).toBe(true)
  })
})
