/**
 * The task list on a Camunda 7 engine's wire through the module (#841, slice U6): the model's tasks
 * screen and its feed read the contract's task search and count over the server's own SDK wire
 * (`POST /task` sorted by creation and then by id, `GET /task/count`, each with the scope's
 * filters), its first page kept 30 s per caller and arguments, and a write tool that answered on
 * the engine drops it for every caller (`dropOnWrite`), so the model that claimed a task reads its
 * assignee anew; a write the engine failed keeps it.
 */

import type { TaskListData } from "@miragon/pulse-screens"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { afterEach, describe, expect, it } from "vitest"
import { createPlugin } from "../../plugin.js"
import { ENGINE_GET_SCREEN, ENGINE_SCREEN_TASKS_DATA } from "../../tool-names.js"
import { ENGINE_FAILURE, WORLD, worldReply } from "../../tools/test-support/engine-world.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  type FakeEngine,
  type RecordedRequest,
  startFakeEngine,
} from "../../tools/test-support/fake-engine.js"

const TASK_ID = "task-1"
const CLAIM = `/task/${TASK_ID}/claim`

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** The world's one open task, at its version 1's review; a claim gives it its assignee. */
function taskRow(assignee: string | undefined) {
  return {
    id: TASK_ID,
    name: "Review order",
    created: "2026-10-10T08:00:00.000+0200",
    priority: 50,
    processInstanceId: WORLD.instanceId,
    processDefinitionId: WORLD.instanceDefinitionId,
    taskDefinitionKey: "review",
    ...(assignee === undefined ? {} : { assignee }),
  }
}

/** The world with its open task, which a claim that went through gives `ada`. */
function claimableWorld(options: { failing: boolean }) {
  let assignee: string | undefined
  return (request: RecordedRequest) => {
    if (request.method === "POST" && request.path === CLAIM) {
      if (options.failing) return ENGINE_FAILURE
      assignee = (request.body as { userId: string }).userId
      return { status: 204 }
    }
    if (request.path === "/task") return { body: [taskRow(assignee)] }
    if (request.path === "/task/count") return { body: { count: 1 } }
    return worldReply(request)
  }
}

/** The module on one engine, each call made by `user` as the MCP request info carries it. */
async function boot(options = { failing: false }) {
  const engine = await startFakeEngine({}, claimableWorld(options))
  engines.push(engine)
  const recording = recordingModuleServer()
  createPlugin({
    engines: [{ id: "fake", baseUrl: engine.baseUrl }],
    toolset: "operations",
  }).register(recording.server)
  const call = (user: string, name: string, args: Record<string, unknown> = {}) =>
    runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, () =>
      recording.tool(name).call(args),
    )
  /** The model's open tasks of the version as `user` reads them. */
  const tasks = async (user: string) =>
    feedPayload<{ data: TaskListData }>(
      await call(user, ENGINE_GET_SCREEN, {
        screen: "tasks",
        processDefinitionId: WORLD.instanceDefinitionId,
      }),
    ).data
  const reads = (path: string) => engine.requests.filter((r) => r.path === path)
  return { call, tasks, reads }
}

describe("the task list on a Camunda 7 engine's wire", () => {
  it("reads the contract's search oldest first and its count, the version's filter in each", async () => {
    const { call, tasks, reads } = await boot()

    const data = await tasks("ada")
    const feed = feedPayload(
      await call("ada", ENGINE_SCREEN_TASKS_DATA, { definitionId: WORLD.instanceDefinitionId }),
    )

    expect(reads("/task").map(({ method, body }) => [method, body])).toEqual([
      [
        "POST",
        {
          processDefinitionId: WORLD.instanceDefinitionId,
          sorting: [
            { sortBy: "created", sortOrder: "asc" },
            { sortBy: "id", sortOrder: "asc" },
          ],
        },
      ],
    ])
    expect(reads("/task/count").map(({ query }) => query)).toEqual([
      { processDefinitionId: WORLD.instanceDefinitionId },
    ])
    expect(data).toMatchObject({
      scope: { definitionId: WORLD.instanceDefinitionId },
      totals: { openTasks: 1 },
      next: null,
    })
    expect(data.rows).toEqual([
      {
        id: TASK_ID,
        instanceId: WORLD.instanceId,
        definition: expect.objectContaining({ bpmnProcessId: WORLD.key, version: 1 }) as unknown,
        elementId: "review",
        elementName: "Review order",
        createdAt: "2026-10-10T06:00:00.000Z",
        priority: 50,
      },
    ])
    expect(feed).toEqual(data)
  })

  it("names a claimed task's assignee at the next read within 30 s, the writer's and another caller's", async () => {
    const { call, tasks, reads } = await boot()
    for (const user of ["ada", "bob"])
      expect((await tasks(user)).rows[0]?.assignee, user).toBe(undefined)
    await tasks("ada")
    expect(reads("/task")).toHaveLength(2)

    await call("ada", "engine_claim_task", { taskId: TASK_ID, userId: "ada" })

    for (const user of ["ada", "bob"])
      expect((await tasks(user)).rows[0]?.assignee, user).toBe("ada")
    expect(reads("/task")).toHaveLength(4)
  })

  it("keeps the floor across a write the engine failed", async () => {
    const { call, tasks, reads } = await boot({ failing: true })
    const first = await tasks("ada")

    await call("ada", "engine_claim_task", { taskId: TASK_ID, userId: "ada" })

    expect(reads(CLAIM)).toHaveLength(1)
    expect(await tasks("ada")).toEqual(first)
    expect(reads("/task")).toHaveLength(1)
  })
})
