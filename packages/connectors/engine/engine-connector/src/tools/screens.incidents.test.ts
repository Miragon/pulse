/**
 * An engine's open root incidents as the model's screen (#767, slice A4): `engine_get_screen` with
 * `screen` `incidents` reads the whole engine's first page with the processes that hold them, a
 * version's page by its id and a later page by its cursor with no process, as the incident list
 * feed sends them; the first page stands on the feed's floor and the processes on the engine
 * screen's, a later page is read each time, and the list is as old as the older of its reads. Over
 * the kit's fake engine on a Camunda 8 profile, the runtime handed in as the engine contract's (the
 * recorded wires of both dialects are screens.incidents.numbers.test.ts's); a version's page and a
 * later page on a Camunda 7 profile, whose version ids the kit's world names and whose cursors it
 * hands out (an offset, which a cluster's rule refuses before it reads).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { IncidentFilter, PageRequest, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { IncidentListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_INCIDENTS_DATA } from "../tool-names.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { INCIDENT_LIST_FORM } from "./test-support/screen-forms.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

/** What the tool asked the engine: each incident search with its page, each list of processes. */
interface Asked {
  readonly searches: (readonly [IncidentFilter, PageRequest])[]
  readonly processes: number[]
}

/** The profiles of a cluster and of a Camunda 7 engine the kit's world stands in for. */
const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** The server over the kit's world on `profile`, what it asks and its incident lists. */
function server(profile: keyof typeof PROFILES = "cluster") {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const asked: Asked = { searches: [], processes: [] }
  runtime.current = new PatchedRuntime(engine, {
    searchIncidents: (filter, page) => {
      asked.searches.push([filter, page])
      return engine.searchIncidents(filter, page)
    },
    listDefinitions: () => {
      asked.processes.push(Date.now())
      return engine.listDefinitions()
    },
  })
  const profiles = { [profile]: PROFILES[profile] }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = recording.tool(name)
    return tool.call((tool.config.inputSchema as z.ZodObject).parse(args))
  }
  const list = async (args: Record<string, unknown>): Promise<IncidentListData> => {
    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "incidents", ...args }),
    )
    if (result.screen !== "incidents") throw new Error(`not an incident list: ${result.screen}`)
    return INCIDENT_LIST_FORM.parse(result.data)
  }
  return { asked, call, list }
}

describe("engine_get_screen's incident list of the whole engine", () => {
  it("reads a page of 50 and the processes once, the processes that hold an incident beside the rows", async () => {
    const { asked, list } = server()

    const data = await list({})

    expect(asked.searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(asked.processes).toHaveLength(1)
    expect(data).not.toHaveProperty("definitionId")
    expect(data.processes?.map(({ bpmnProcessId }) => bpmnProcessId)).toEqual([
      "pulse-order",
      "pulse-label",
    ])
    expect(data.totals).toStrictEqual({ processes: 2, incidents: 2 })
    expect(data.rows.map(({ elementId }) => elementId).sort()).toEqual([
      "Activity_ChargePayment",
      "Activity_RenderLabel",
    ])
  })

  it("reads its first page once in the floor's 30 s, for the model and the feed alike", async () => {
    const { asked, call, list } = server()

    const first = await list({})
    const again = await list({})
    const feed = feedPayload(await call(ENGINE_SCREEN_INCIDENTS_DATA, {}))

    expect(asked.searches).toHaveLength(1)
    expect(asked.processes).toHaveLength(1)
    expect(again).toEqual(first)
    expect(feed).toEqual(first)
  })

  it("shares the engine screen's processes, and is as old as the older of its reads", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T09:00:00.000Z") })
    const { asked, call, list } = server()

    const engine = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "engine" }),
    )
    vi.setSystemTime(new Date("2026-11-30T09:00:10.000Z"))
    const data = await list({})

    expect(asked.processes).toHaveLength(1)
    expect(asked.searches).toHaveLength(1)
    expect(engine.data.asOf).toBe("2026-11-30T09:00:00.000Z")
    expect(data.asOf).toBe("2026-11-30T09:00:00.000Z")
  })
})

describe("engine_get_screen's incident list of a version and of a later page", () => {
  it("reads a version's page by its id, names the version and reads no process", async () => {
    const { asked, list } = server("c7")

    const data = await list({ processDefinitionId: "pulse-order:1" })

    expect(asked.searches).toStrictEqual([[{ definitionId: "pulse-order:1" }, { limit: 50 }]])
    expect(asked.processes).toEqual([])
    expect(data).toMatchObject({ definitionId: "pulse-order:1", processes: null, totals: null })
    expect(data.rows.map(({ elementId }) => elementId)).toEqual(["Activity_ChargePayment"])
  })

  it("reads a later page by its cursor each time, with no process", async () => {
    const { asked, list } = server("c7")

    const later = await list({ after: "1" })
    await list({ after: "1" })

    expect(asked.searches).toStrictEqual([
      [{}, { limit: 50, after: "1" }],
      [{}, { limit: 50, after: "1" }],
    ])
    expect(asked.processes).toEqual([])
    expect(later).toMatchObject({ processes: null, totals: null, next: null })
    expect(later.rows).toHaveLength(1)
  })
})
