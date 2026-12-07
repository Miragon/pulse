/**
 * The model's incident list narrowed by its filters (#841, slice M5): `engine_get_screen` with
 * `screen` `incidents` takes an instance, an element, a type and a window of when they were raised
 * in the names `engine_list_incidents` takes them by, each asked of the engine contract's search as
 * its proven field (`instanceId`, `elementId`, `type`, `createdAfter`, `createdBefore`), the window
 * strictly after and before its bounds, in any scope; a filtered page carries no processes and no
 * sum and reads none; the incident list's feed takes the same filters and shares the tool's floor.
 * Over the kit's fake engine on a Camunda 8 profile and a Camunda 7 one, the runtime handed in as
 * the engine contract's (the recorded wires of both dialects are
 * data/screens/incident-list-data.filters.numbers.test.ts's, what the builder refuses before it
 * reads screens.incident-filters.refusals.test.ts's).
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
})

/** The profiles of a cluster and of a Camunda 7 engine the kit's world stands in for. */
const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** The server over the kit's world on `profile`: each incident search it asks, its lists, a call. */
function server(profile: keyof typeof PROFILES = "cluster") {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const searches: (readonly [IncidentFilter, PageRequest])[] = []
  const processes: number[] = []
  runtime.current = new PatchedRuntime(engine, {
    searchIncidents: (filter, page) => {
      searches.push([filter, page])
      return engine.searchIncidents(filter, page)
    },
    listDefinitions: () => {
      processes.push(searches.length)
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
  return { searches, processes, call, list }
}

const ids = (data: IncidentListData) => data.rows.map(({ id }) => id)

describe("engine_get_screen's incident list narrowed by its filters", () => {
  it("asks the contract's search for each filter as its field, a window strictly after and before its bounds", async () => {
    const { searches, processes, list } = server()

    const data = await list({
      processInstanceId: "2251799813685250",
      activityId: "Activity_ChargePayment",
      incidentType: "JOB_NO_RETRIES",
      incidentTimestampAfter: "2026-11-01T08:30:00+02:00",
      incidentTimestampBefore: "2026-11-02",
    })

    expect(searches).toStrictEqual([
      [
        {
          instanceId: "2251799813685250",
          elementId: "Activity_ChargePayment",
          type: "JOB_NO_RETRIES",
          createdAfter: "2026-11-01T06:30:00.001Z",
          createdBefore: "2026-11-02T00:00:00.000Z",
        },
        { limit: 50 },
      ],
    ])
    expect(processes).toEqual([])
    expect(data).toMatchObject({ processes: null, totals: null })
  })

  it("narrows a version's list and a process's within their scope", async () => {
    const { searches, list } = server("c7")

    await list({ processDefinitionId: "pulse-order:1", incidentType: "failedJob" })
    await list({ processDefinitionKey: "pulse-order", activityId: "Activity_ChargePayment" })

    expect(searches.map(([filter]) => filter)).toStrictEqual([
      { definitionId: "pulse-order:1", type: "failedJob" },
      { bpmnProcessId: "pulse-order", tenantId: null, elementId: "Activity_ChargePayment" },
    ])
  })

  it("gives the whole list's rows that hold each filter, a row raised at a bound outside it", async () => {
    const { list } = server("c7")
    const whole = await list({})
    const [newest, oldest] = whole.rows
    if (newest === undefined || oldest === undefined)
      throw new Error("the world lists one incident")
    // The kit's world raises both at one instant: a bound a millisecond off holds both.
    const raised = Date.parse(newest.createdAt)
    const off = (ms: number) => new Date(raised + ms).toISOString()

    const cases: readonly (readonly [Record<string, string>, readonly string[]])[] = [
      [{ processInstanceId: newest.instanceId }, [newest.id]],
      [{ activityId: oldest.elementId }, [oldest.id]],
      [{ incidentType: newest.type }, ids(whole)],
      [{ incidentType: "pulse-no-such-type" }, []],
      [{ incidentTimestampAfter: newest.createdAt }, []],
      [{ incidentTimestampAfter: off(-1) }, ids(whole)],
      [{ incidentTimestampBefore: newest.createdAt }, []],
      [{ incidentTimestampBefore: off(1) }, ids(whole)],
      [{ activityId: newest.elementId, incidentTimestampBefore: off(1) }, [newest.id]],
    ]

    expect(whole.next).toBeNull()
    expect(Date.parse(oldest.createdAt)).toBe(raised)
    for (const [args, expected] of cases) {
      expect(ids(await list(args)), JSON.stringify(args)).toEqual(expected)
    }
  })

  it("reads the processes on the whole engine's first page without a filter alone", async () => {
    const { processes, list } = server()

    const whole = await list({})
    await list({ incidentType: "JOB_NO_RETRIES" })

    expect(processes).toHaveLength(1)
    expect(whole.totals).toStrictEqual({ processes: 2, incidents: 2 })
  })

  it("gives the feed asked alike the tool's page, from one search in the floor", async () => {
    const { searches, call, list } = server("c7")
    const filters = { activityId: "Activity_RenderLabel", incidentType: "failedTask" }

    const tool = await list(filters)
    const feed = feedPayload(await call(ENGINE_SCREEN_INCIDENTS_DATA, filters))

    expect(feed).toEqual(tool)
    expect(searches).toHaveLength(1)
    expect(tool.rows.map(({ elementId }) => elementId)).toEqual(["Activity_RenderLabel"])
  })
})
