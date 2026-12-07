/**
 * An engine's open user tasks as the model's screen (#841, slice U6): `engine_get_screen` with
 * `screen` `tasks` reads a page of 50 open tasks, the oldest first, of the whole engine, a version
 * or a process in its tenant, at an element (`activityId`) or of an instance (`processInstanceId`),
 * and on every page their count, as the task list feed sends them; the first page stands on the
 * feed's floor, a later page is read each time with its count. Over the kit's fake engine with its
 * read world (ORD-1001's and ORD-2001's reviews, the world's open tasks) on a Camunda 8 profile,
 * the runtime handed in as the engine contract's (the recorded wires of both dialects are the
 * numbers tests'); a version's page, an instance's and a later page on a Camunda 7 profile, whose
 * ids the kit's world names and whose cursors it hands out (an offset, which a cluster's rule
 * refuses before it reads). A count the engine stopped at is a lower bound, and a page that holds
 * a part says so.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import {
  type PageRequest,
  type ProcessRuntime,
  RuntimeError,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { TaskListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_TASKS_DATA } from "../tool-names.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { TASK_LIST_FORM } from "./test-support/screen-forms.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

afterEach(() => {
  runtime.current = {}
})

/** What the tool asked the engine: each task search with its page, each count with its filter. */
interface Asked {
  readonly searches: (readonly [TaskFilter, PageRequest])[]
  readonly counts: TaskFilter[]
}

/** The profiles of a cluster and of a Camunda 7 engine the kit's world stands in for. */
const PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** The server over the kit's read world on `profile`, what it asks and its task lists. */
function server(profile: keyof typeof PROFILES = "cluster", patch: Partial<ProcessRuntime> = {}) {
  const engine: ProcessRuntime = new FakeEngine(FakeWorld.seed().state)
  const asked: Asked = { searches: [], counts: [] }
  runtime.current = new PatchedRuntime(engine, {
    searchOpenTasks: (filter, page) => {
      asked.searches.push([filter, page])
      return engine.searchOpenTasks(filter, page)
    },
    countOpenTasks: (filter) => {
      asked.counts.push(filter)
      return engine.countOpenTasks(filter)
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
  const list = async (args: Record<string, unknown>): Promise<TaskListData> => {
    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "tasks", ...args }),
    )
    if (result.screen !== "tasks") throw new Error(`not a task list: ${result.screen}`)
    return TASK_LIST_FORM.parse(result.data)
  }
  return { asked, call, list }
}

const REVIEW = "Activity_ReviewOrder"

describe("engine_get_screen's task list of the whole engine", () => {
  it("reads a page of 50 open tasks, the oldest first, and their count", async () => {
    const { asked, list } = server()

    const data = await list({})

    expect(asked.searches).toStrictEqual([[{}, { limit: 50 }]])
    expect(asked.counts).toStrictEqual([{}])
    expect(data).toMatchObject({ scope: {}, totals: { openTasks: 2 }, next: null })
    expect(data.part).toBeUndefined()
    expect(data.rows.map(({ instanceId, elementId }) => [instanceId, elementId])).toEqual([
      ["fake-ORD-1001", REVIEW],
      ["fake-ORD-2001", REVIEW],
    ])
  })

  it("reads its first page once in the floor's 30 s, for the model and the feed alike", async () => {
    const { asked, call, list } = server()

    const first = await list({})
    const again = await list({})
    const feed = feedPayload(await call(ENGINE_SCREEN_TASKS_DATA, {}))
    await list({ activityId: REVIEW })

    expect(asked.searches).toHaveLength(2)
    expect(asked.counts).toHaveLength(2)
    expect(again).toEqual(first)
    expect(feed).toEqual(first)
  })

  it("says a count the engine stopped at as a lower bound, and a page that holds a part", async () => {
    const { list } = server("cluster", {
      searchOpenTasks: async (filter, page) => ({
        ...(await new FakeEngine(FakeWorld.seed().state).searchOpenTasks(filter, page)),
        part: true,
      }),
      countOpenTasks: () => Promise.resolve({ count: 10_000, atLeast: true }),
    })

    const data = await list({})

    expect(data.totals).toStrictEqual({ openTasks: 10_000, openTasksAtLeast: true })
    expect(data.part).toBe(true)
  })

  it("fails as a read fails, never a list of zeros", async () => {
    const down = new RuntimeError("unreachable", "The count failed.")
    const { call } = server("cluster", { countOpenTasks: () => Promise.reject(down) })

    const result = (await call("engine_get_screen", { screen: "tasks" })) as {
      readonly isError?: boolean
      readonly content: readonly { readonly text?: string }[]
    }

    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toMatch(/^\[unreachable\] .*The count failed\./)
  })
})

describe("engine_get_screen's task list of a process, a version, an element, an instance and a later page", () => {
  it("reads a process in the tenant its key names at an element, every read scoped, and names it", async () => {
    const { asked, list } = server()
    const scope = { bpmnProcessId: "pulse-order", tenantId: null, elementId: REVIEW }

    const data = await list({ processDefinitionKey: "pulse-order", activityId: REVIEW })

    expect(asked.searches).toStrictEqual([[scope, { limit: 50 }]])
    expect(asked.counts).toStrictEqual([scope])
    expect(data.scope).toStrictEqual(scope)
    expect(data.totals).toStrictEqual({ openTasks: 2 })
  })

  it("reads a version's page and an instance's by their ids and names them", async () => {
    const { asked, list } = server("c7")

    const version = await list({ processDefinitionId: "pulse-order:2" })
    const instance = await list({ processInstanceId: "fake-ORD-1001" })

    expect(asked.searches.map(([filter]) => filter)).toStrictEqual([
      { definitionId: "pulse-order:2" },
      { instanceId: "fake-ORD-1001" },
    ])
    expect(version.scope).toStrictEqual({ definitionId: "pulse-order:2" })
    expect(version.rows.map(({ instanceId }) => instanceId)).toEqual(["fake-ORD-2001"])
    expect(instance.rows.map(({ id }) => id)).toEqual(["task-of-fake-ORD-1001"])
  })

  it("reads a later page by its cursor each time, with its count", async () => {
    const { asked, list } = server("c7")

    const later = await list({ after: "1" })
    await list({ after: "1" })

    expect(asked.searches).toStrictEqual([
      [{}, { limit: 50, after: "1" }],
      [{}, { limit: 50, after: "1" }],
    ])
    expect(asked.counts).toStrictEqual([{}, {}])
    expect(later).toMatchObject({ totals: { openTasks: 2 }, next: null })
    expect(later.rows.map(({ instanceId }) => instanceId)).toEqual(["fake-ORD-2001"])
  })
})
