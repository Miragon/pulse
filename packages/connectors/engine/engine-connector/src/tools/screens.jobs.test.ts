/**
 * An engine's open jobs as the model's screen (#841, slice M6): `engine_get_screen` with `screen`
 * `jobs` reads a page of 50 of every open job or of those without retries (`failedOnly`), of the
 * whole engine, a version or a process in its tenant, and on every page the counts of both, as the
 * job list feed sends them; the first page stands on the feed's floor, a later page is read each
 * time with its counts. Over the kit's fake engine with its job world (a job failed with retries
 * left beside the read world's two without retries) on a Camunda 8 profile, the runtime handed in
 * as the engine contract's (the recorded wires of both dialects are the numbers tests'); a
 * version's page and a later page on a Camunda 7 profile, whose version ids the kit's world names
 * and whose cursors it hands out (an offset, which a cluster's rule refuses before it reads). Since
 * #941 a list narrows to an element (`activityId`) and an instance (`processInstanceId`), each read
 * scoped by both, the feed's `element` and `instance` on the same floor (on a Camunda 7 profile,
 * whose instance ids the kit's world names), and a later page at an element on Camunda 7 reads by
 * the cursor of the element's two lists, its own and its body's.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import {
  type JobFilter,
  type PageRequest,
  type ProcessRuntime,
  RuntimeError,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { JobListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_JOBS_DATA } from "../tool-names.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { JOB_LIST_FORM } from "./test-support/screen-forms.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

/** What the tool asked the engine: each job search with its page, each count with its filter. */
interface Asked {
  readonly searches: (readonly [JobFilter, PageRequest])[]
  readonly counts: JobFilter[]
}

/** The profiles of a cluster and of a Camunda 7 engine the kit's world stands in for. */
const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** The server over the kit's job world on `profile`, what it asks and its job lists. */
function server(profile: keyof typeof PROFILES = "cluster", patch: Partial<ProcessRuntime> = {}) {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seedWithJobs().state)
  const asked: Asked = { searches: [], counts: [] }
  runtime.current = new PatchedRuntime(engine, {
    searchJobs: (filter, page) => {
      asked.searches.push([filter, page])
      return engine.searchJobs(filter, page)
    },
    countJobs: (filter) => {
      asked.counts.push(filter)
      return engine.countJobs(filter)
    },
    ...patch,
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
  const list = async (args: Record<string, unknown>): Promise<JobListData> => {
    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "jobs", ...args }),
    )
    if (result.screen !== "jobs") throw new Error(`not a job list: ${result.screen}`)
    return JOB_LIST_FORM.parse(result.data)
  }
  return { asked, call, list }
}

const BOTH_COUNTS = [{}, { withoutRetries: true }]

describe("engine_get_screen's job list of the whole engine", () => {
  it("reads a page of 50 of every open job, without retries first, and both counts", async () => {
    const { asked, list } = server()

    const data = await list({})

    expect(asked.searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(asked.counts).toStrictEqual(BOTH_COUNTS)
    expect(data).toMatchObject({ scope: {}, segment: "all", next: null })
    expect(data.counts).toStrictEqual({ all: 3, withoutRetries: 2 })
    expect(data.rows.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0, 2])
    expect(data.rows.map(({ elementId }) => elementId)).toEqual([
      "Activity_ChargePayment",
      "Activity_RenderLabel",
      "Activity_SendInvoice",
    ])
  })

  it("lists those without retries alone with failedOnly, and counts both still", async () => {
    const { asked, list } = server()

    const data = await list({ failedOnly: true })

    expect(asked.searches).toStrictEqual([[{ withoutRetries: true }, { limit: 50 }]])
    expect(asked.counts).toStrictEqual(BOTH_COUNTS)
    expect(data.segment).toBe("withoutRetries")
    expect(data.counts).toStrictEqual({ all: 3, withoutRetries: 2 })
    expect(data.rows.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0])
  })

  it("reads its first page once in the floor's 30 s, for the model and the feed alike", async () => {
    const { asked, call, list } = server()

    const first = await list({ failedOnly: true })
    const again = await list({ failedOnly: true })
    const feed = feedPayload(await call(ENGINE_SCREEN_JOBS_DATA, { failedOnly: true }))
    await list({})

    expect(asked.searches).toHaveLength(2)
    expect(asked.counts).toHaveLength(4)
    expect(again).toEqual(first)
    expect(feed).toEqual(first)
  })

  it("fails as a read fails, never a list of zeros", async () => {
    const down = new RuntimeError("unreachable", "The count failed.")
    const { call } = server("cluster", { countJobs: () => Promise.reject(down) })

    const result = (await call("engine_get_screen", { screen: "jobs" })) as {
      readonly isError?: boolean
      readonly content: readonly { readonly text?: string }[]
    }

    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toMatch(/^\[unreachable\] .*The count failed\./)
  })
})

describe("engine_get_screen's job list of a process, of a version and of a later page", () => {
  it("reads a process in the tenant its key names, every read scoped, and names it", async () => {
    const { asked, list } = server()
    const scope = { bpmnProcessId: "pulse-order", tenantId: null }

    const data = await list({ processDefinitionKey: "pulse-order" })

    expect(asked.searches).toStrictEqual([[scope, { limit: 50 }]])
    expect(asked.counts).toStrictEqual([scope, { ...scope, withoutRetries: true }])
    expect(data.scope).toStrictEqual(scope)
    expect(data.counts).toStrictEqual({ all: 1, withoutRetries: 1 })
    expect(data.rows.map(({ definition }) => definition?.bpmnProcessId)).toEqual(["pulse-order"])
  })

  it("reads a version's page by its id and names the version", async () => {
    const { asked, list } = server("c7")

    const data = await list({ processDefinitionId: "pulse-order:1" })

    expect(asked.searches).toStrictEqual([[{ definitionId: "pulse-order:1" }, { limit: 50 }]])
    expect(data.scope).toStrictEqual({ definitionId: "pulse-order:1" })
    expect(data.rows.map(({ elementId }) => elementId)).toEqual(["Activity_ChargePayment"])
  })

  it("reads a later page by its cursor each time, with both counts", async () => {
    const { asked, list } = server("c7")

    const later = await list({ after: "2" })
    await list({ after: "2" })

    expect(asked.searches).toStrictEqual([
      [{}, { limit: 50, after: "2" }],
      [{}, { limit: 50, after: "2" }],
    ])
    expect(asked.counts).toStrictEqual([...BOTH_COUNTS, ...BOTH_COUNTS])
    expect(later).toMatchObject({ counts: { all: 3, withoutRetries: 2 }, next: null })
    expect(later.rows.map(({ retriesLeft }) => retriesLeft)).toEqual([2])
  })
})

describe("engine_get_screen's job list at an element and of an instance (#941)", () => {
  const CHARGE = "Activity_ChargePayment"

  it("narrows a process's jobs to an element, every read scoped, and names it", async () => {
    const { asked, list } = server()
    const scope = { bpmnProcessId: "pulse-order", tenantId: null, elementId: CHARGE }

    const data = await list({ processDefinitionKey: "pulse-order", activityId: CHARGE })

    expect(asked.searches).toStrictEqual([[scope, { limit: 50 }]])
    expect(asked.counts).toStrictEqual([scope, { ...scope, withoutRetries: true }])
    expect(data.scope).toStrictEqual(scope)
    expect(data.counts).toStrictEqual({ all: 1, withoutRetries: 1 })
    expect(data.rows.map(({ elementId }) => elementId)).toEqual([CHARGE])
  })

  it("reads an instance's jobs by its id, and the feed's of the same instance on the same floor", async () => {
    const { asked, call, list } = server("c7")
    const instanceIds = (await list({})).rows.map(({ instanceId }) => instanceId)
    const instance = instanceIds[2] ?? expect.fail("no third job")

    const data = await list({ processInstanceId: instance, failedOnly: true })
    const feed = feedPayload(await call(ENGINE_SCREEN_JOBS_DATA, { instance, failedOnly: true }))

    expect(asked.searches.slice(1)).toStrictEqual([
      [{ instanceId: instance, withoutRetries: true }, { limit: 50 }],
    ])
    expect(data.scope).toStrictEqual({ instanceId: instance })
    expect(data).toMatchObject({ segment: "withoutRetries", counts: { all: 1, withoutRetries: 0 } })
    expect(data.rows).toEqual([])
    expect(feed).toEqual(data)
  })

  it("narrows the whole engine to an element and an instance at once", async () => {
    const { asked, list } = server("c7")
    const [first] = (await list({})).rows
    const instance = first?.instanceId ?? expect.fail("no job")
    const scope = { instanceId: instance, elementId: first.elementId }

    const data = await list({ processInstanceId: instance, activityId: first.elementId })

    expect(asked.searches.slice(1)).toStrictEqual([[scope, { limit: 50 }]])
    expect(data.scope).toStrictEqual(scope)
    expect(data.rows.map(({ id }) => id)).toEqual([first.id])
  })

  it("reads a later page at an element on Camunda 7 by the cursor of its two lists", async () => {
    const { asked, list } = server("c7")

    await list({ activityId: CHARGE, after: "1,-" })

    expect(asked.searches).toStrictEqual([[{ elementId: CHARGE }, { limit: 50, after: "1,-" }]])
  })
})
