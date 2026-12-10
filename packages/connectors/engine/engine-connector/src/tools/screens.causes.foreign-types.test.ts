/**
 * What the cause list makes of an incident type a cluster cannot hold (#671, slice S7a): the
 * model's `engine_get_screen` refuses it, since its caller named another engine's word, where the
 * page's feed, which asks every engine for the type one of them named (a Camunda 7 cause opened
 * across engines, the type picked in its filter), answers that the cluster holds no incident of it,
 * exactly: no process, no cause, a count of 0 at a cause's element, a read complete. A Camunda 7
 * word is answered so before anything is read; the type 8.10 adds, on 8.9, once the cluster's
 * version is read and before any incident search. Over the kit's fake engine, the runtime handed in
 * as the engine contract's.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { IncidentFilter, PageRequest, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { CauseListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { z } from "zod"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_CAUSES_DATA } from "../tool-names.js"
import { feedPayload } from "./test-support/feed-payload.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

const CLUSTER = { url: "http://127.0.0.1:9/v2", flavor: "camunda8" }

interface Answer {
  readonly error: boolean
  readonly text: string
  readonly data: CauseListData | undefined
}

/**
 * The server over the kit's world on a cluster at `version`: the type of each incident search it
 * asks, how often it read the cluster's version, and a call's answer.
 */
function server(version: string) {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const searched: (string | undefined)[] = []
  const reads = { version: 0 }
  runtime.current = new PatchedRuntime(engine, {
    describeEngine: () => {
      reads.version += 1
      return Promise.resolve({ product: "Camunda 8", version })
    },
    searchIncidents: (filter: IncidentFilter, page: PageRequest) => {
      searched.push(filter.type)
      return engine.searchIncidents(filter, page)
    },
  })
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(
      engineModule.configFromEnv({
        ENGINES_JSON: JSON.stringify({ profiles: { cluster: CLUSTER } }),
      }),
    )
    .register(recording.server)
  const call = async (name: string, args: Record<string, unknown>): Promise<Answer> => {
    const schema = recording.tool(name).config.inputSchema as z.ZodObject
    const result = (await recording.tool(name).call(schema.parse(args))) as {
      readonly isError?: boolean
      readonly content: readonly { readonly text?: string }[]
    }
    const error = result.isError === true
    const text = result.content.map((part) => part.text).join("")
    return { error, text, data: error ? undefined : feedPayload<CauseListData>(result) }
  }
  return { searched, reads, call }
}

/** What an answer that holds no incident says, read whole. */
const NONE = {
  read: { incidents: 0, complete: true, olderBefore: null },
  totals: { processes: 0, incidents: 0, lastHour: 0 },
  processes: [],
  groups: [],
  types: [],
}

describe("a Camunda 7 type on a cluster", () => {
  it("is no incident there for the page's feed, read of nothing, and refused for the model", async () => {
    const { searched, reads, call } = server("8.10.9")

    const list = await call(ENGINE_SCREEN_CAUSES_DATA, { incidentType: "failedJob" })
    const cause = await call(ENGINE_SCREEN_CAUSES_DATA, {
      process: "pulse-order",
      activityId: "Activity_ChargePayment",
      incidentType: "failedJob",
      messageSignature: "charge failed",
    })
    const refused = await call("engine_get_screen", { screen: "causes", incidentType: "failedJob" })

    expect([list.error, cause.error], `${list.text} ${cause.text}`).toEqual([false, false])
    expect(list.data).toMatchObject({ engine: "cluster", filter: { type: "failedJob" }, ...NONE })
    expect(list.data?.unread ?? []).toEqual([])
    expect(cause.data).toMatchObject({
      ...NONE,
      cause: { atElement: { count: 0 }, rows: [], next: null },
    })
    expect(refused.error).toBe(true)
    expect(refused.text).toMatch(
      /^\[INVALID_SELECTION\] incidentType "failedJob" is no incident type on engine "cluster"/,
    )
    expect([searched, reads.version]).toEqual([[], 0])
  })

  it("reads a cluster's own word as before", async () => {
    const { searched, call } = server("8.10.9")

    const read = await call(ENGINE_SCREEN_CAUSES_DATA, { incidentType: "JOB_NO_RETRIES" })

    expect(read.error, read.text).toBe(false)
    expect(searched.length).toBeGreaterThan(0)
    expect(new Set(searched)).toEqual(new Set(["JOB_NO_RETRIES"]))
  })
})

describe("the type 8.10 adds, on a cluster of 8.9", () => {
  const LATER = "SECRET_RESOLUTION_ERROR"

  it("is no incident there for the page's feed once it read the version, and refused for the model", async () => {
    const { searched, reads, call } = server("8.9.28")

    const list = await call(ENGINE_SCREEN_CAUSES_DATA, { incidentType: LATER })
    const refused = await call("engine_get_screen", { screen: "causes", incidentType: LATER })

    expect(list.error, list.text).toBe(false)
    expect(list.data).toMatchObject({ engine: "cluster", filter: { type: LATER }, ...NONE })
    expect(refused).toMatchObject({
      error: true,
      text: expect.stringMatching(
        new RegExp(
          `^\\[INVALID_SELECTION\\] incidentType "${LATER}" is no incident type on engine ` +
            '"cluster", a cluster of 8\\.9\\.28: ',
        ),
      ) as unknown,
    })
    expect(searched).not.toContain(LATER)
    expect(reads.version).toBeGreaterThan(0)
  })
})
