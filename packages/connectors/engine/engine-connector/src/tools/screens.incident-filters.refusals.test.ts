/**
 * What the incident list refuses of its filters before it reads (#841, slice M5), for the model's
 * `engine_get_screen` and the page's feed alike, since its builder refuses it in the names both
 * take: on a cluster a Camunda 7 instance's id (`processInstanceId` takes a key there) and a type
 * none of the cluster's versions names (it answers such a type with 400), each in words that lead
 * to a call that answers, and the type 8.10 adds on 8.9 once the cluster's version is read, before
 * the search; on Camunda 7 every type reads, its own and a process's, and no version is read. A cursor is held
 * to the incident search the filter asks: Camunda 7 pages an element's list by the places of the
 * element's list and its body's, and the whole list by one. A time that is no ISO 8601 date the
 * schema refuses. Over the kit's fake engine, the runtime handed in as the engine contract's.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import type { IncidentFilter, PageRequest, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_INCIDENTS_DATA } from "../tool-names.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

const CLUSTER_TYPES =
  "AD_HOC_SUB_PROCESS_NO_RETRIES, CALLED_DECISION_ERROR, CALLED_ELEMENT_ERROR, CONDITION_ERROR, " +
  "DECISION_EVALUATION_ERROR, EXECUTION_LISTENER_NO_RETRIES, EXTRACT_VALUE_ERROR, FORM_NOT_FOUND, " +
  "IO_MAPPING_ERROR, JOB_NO_RETRIES, MESSAGE_SIZE_EXCEEDED, RESOURCE_NOT_FOUND, " +
  "SECRET_RESOLUTION_ERROR, TASK_LISTENER_NO_RETRIES, UNHANDLED_ERROR_EVENT, UNKNOWN, UNSPECIFIED"

/**
 * The server over the kit's world on `profile`, its engine at `version`: each incident search it
 * asks, how often it read the engine's version and the versions of a process, and a call.
 */
function server(profile: keyof typeof PROFILES, version = "8.10.9") {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const searches: (readonly [IncidentFilter, PageRequest])[] = []
  const reads = { version: 0, versions: 0 }
  runtime.current = new PatchedRuntime(engine, {
    describeEngine: () => {
      reads.version += 1
      return Promise.resolve({ product: "Camunda 8", version })
    },
    listVersions: (bpmnProcessId, tenantId) => {
      reads.versions += 1
      return engine.listVersions(bpmnProcessId, tenantId)
    },
    searchIncidents: (filter, page) => {
      searches.push([filter, page])
      return page.after === undefined
        ? engine.searchIncidents(filter, page)
        : Promise.resolve({ items: [] })
    },
  })
  const profiles = { [profile]: PROFILES[profile] }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const schema = (name: string) => recording.tool(name).config.inputSchema as z.ZodObject
  const call = async (name: string, args: Record<string, unknown>) =>
    (await recording.tool(name).call(schema(name).parse(args))) as {
      readonly isError?: boolean
      readonly content: readonly { readonly text?: string }[]
    }
  const text = async (name: string, args: Record<string, unknown>) => {
    const result = await call(name, args)
    return { error: result.isError === true, text: result.content.map((p) => p.text).join("") }
  }
  return { searches, reads, schema, text }
}

const SCREEN = "engine_get_screen"

describe("the incident list's filters a cluster cannot hold", () => {
  it("refuses a Camunda 7 instance's id before it reads, and names the search that finds one", async () => {
    const { searches, text } = server("cluster")
    const id = "0488e88f-ea3a-11f1-bff2-824fc9c3c53e"

    const refused = await text(SCREEN, { screen: "incidents", processInstanceId: id })
    const found = await text(SCREEN, { screen: "find", text: "ORD-1002" })

    expect(refused).toEqual({
      error: true,
      text:
        `[INVALID_SELECTION] processInstanceId "${id}" is no instance on engine "cluster": it ` +
        "takes the instance's numeric processInstanceKey. engine_get_screen with screen find " +
        "finds an instance by its business key.",
    })
    expect(searches).toEqual([])
    expect(found.error).toBe(false)
    expect(found.text).toContain('"ORD-1002"')
  })

  it.each(["failedJob", "FAILED_JOB", "job_no_retries"])(
    "refuses the type %j before it reads, naming the cluster's types, one of which reads",
    async (type) => {
      const { searches, text } = server("cluster")

      const refused = await text(SCREEN, { screen: "incidents", incidentType: type })
      const read = await text(SCREEN, { screen: "incidents", incidentType: "JOB_NO_RETRIES" })

      expect(refused).toEqual({
        error: true,
        text:
          `[INVALID_SELECTION] incidentType "${type}" is no incident type on engine "cluster": it ` +
          `takes a cluster's word: ${CLUSTER_TYPES} (SECRET_RESOLUTION_ERROR from 8.10 on).`,
      })
      expect(read.error).toBe(false)
      expect(searches.map(([filter]) => filter)).toEqual([{ type: "JOB_NO_RETRIES" }])
    },
  )

  it("refuses alike for the page's feed, in the names it takes them by", async () => {
    const { searches, text } = server("cluster")

    const type = await text(ENGINE_SCREEN_INCIDENTS_DATA, { incidentType: "failedJob" })
    const instance = await text(ENGINE_SCREEN_INCIDENTS_DATA, { processInstanceId: "ORD-1002" })

    expect(type.text).toMatch(/^\[INVALID_SELECTION\] incidentType "failedJob" is no incident type/)
    expect(instance.text).toMatch(
      /^\[INVALID_SELECTION\] processInstanceId "ORD-1002" is no instance/,
    )
    expect([type.error, instance.error, searches]).toEqual([true, true, []])
  })
})

describe("the type a later version of a cluster names", () => {
  const LATER = "SECRET_RESOLUTION_ERROR"
  const OF_8_9 = CLUSTER_TYPES.replace(`${LATER}, `, "")

  it("refuses 8.10's type on 8.9 once it read the version, before the process and the search", async () => {
    const { searches, reads, text } = server("cluster", "8.9.28")

    const refused = await text(SCREEN, { screen: "incidents", incidentType: LATER })
    const inProcess = await text(SCREEN, {
      screen: "incidents",
      processDefinitionKey: "pulse-order",
      incidentType: LATER,
    })
    const feed = await text(ENGINE_SCREEN_INCIDENTS_DATA, { incidentType: LATER })
    const read = await text(SCREEN, { screen: "incidents", incidentType: "JOB_NO_RETRIES" })

    const words =
      `[INVALID_SELECTION] incidentType "${LATER}" is no incident type on engine "cluster", a ` +
      `cluster of 8.9.28: it takes a word of that version: ${OF_8_9}.`
    expect([refused, inProcess, feed]).toEqual([
      { error: true, text: words },
      { error: true, text: words },
      { error: true, text: words },
    ])
    expect(read.error).toBe(false)
    expect(searches.map(([filter]) => filter)).toEqual([{ type: "JOB_NO_RETRIES" }])
    expect(reads).toEqual({ version: 4, versions: 0 })
  })

  it("reads 8.10's type on 8.10 and on a version it cannot read, as the cluster answers", async () => {
    for (const version of ["8.10.9", "main-SNAPSHOT"]) {
      const { searches, reads, text } = server("cluster", version)

      const read = await text(SCREEN, { screen: "incidents", incidentType: LATER })
      const inProcess = await text(SCREEN, {
        screen: "incidents",
        processDefinitionKey: "pulse-order",
        incidentType: LATER,
      })

      expect([read.error, inProcess.error], `${read.text} ${inProcess.text}`).toEqual([
        false,
        false,
      ])
      expect(searches.map(([filter]) => filter.type)).toEqual([LATER, LATER])
      expect(reads.versions).toBeGreaterThan(0)
    }
  })
})

describe("the incident list's filters on Camunda 7", () => {
  it("reads every type, its own and any a process raises, and no version for it", async () => {
    const { searches, reads, text } = server("c7", "7.24.0")

    for (const type of [
      "failedJob",
      "JOB_NO_RETRIES",
      "orderRejected",
      "SECRET_RESOLUTION_ERROR",
    ]) {
      expect((await text(SCREEN, { screen: "incidents", incidentType: type })).error).toBe(false)
    }

    expect(searches.map(([filter]) => filter.type)).toEqual([
      "failedJob",
      "JOB_NO_RETRIES",
      "orderRejected",
      "SECRET_RESOLUTION_ERROR",
    ])
    expect(reads.version).toBe(0)
  })

  it("holds a cursor to the search its filter asks: an element's places, else one", async () => {
    const { searches, text } = server("c7")
    const atElement = { screen: "incidents", activityId: "Activity_ChargePayment" }

    const element = await text(SCREEN, { ...atElement, after: "0,-" })
    const plainAtElement = await text(SCREEN, { ...atElement, after: "50" })
    const elementsWithout = await text(SCREEN, { screen: "incidents", after: "0,-" })

    expect(element.error).toBe(false)
    expect(searches.map(([, page]) => page.after)).toEqual(["0,-"])
    for (const refused of [plainAtElement, elementsWithout]) {
      expect(refused.error).toBe(true)
      expect(refused.text).toMatch(/^\[INVALID_SELECTION\] after "[^"]+" is no page cursor/)
    }
  })

  it("takes a time that is an ISO 8601 date, none other", () => {
    const { schema } = server("c7")

    for (const name of ["incidentTimestampAfter", "incidentTimestampBefore"]) {
      const at = (value: string) => schema(SCREEN).safeParse({ screen: "incidents", [name]: value })
      expect(at("2026-11-01").success).toBe(true)
      expect(at("2026-11-01T08:30:00.000+02:00").success).toBe(true)
      expect(at("2026-11-01T08:30:00").success).toBe(false)
      expect(at("yesterday").success).toBe(false)
    }
  })
})
