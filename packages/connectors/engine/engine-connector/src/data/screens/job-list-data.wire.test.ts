/**
 * The job list on a Camunda 7 engine's wire through the module (#841, slice M6): the model's jobs
 * screen and its feed read the contract's job search and counts over the server's own SDK wire
 * (`POST /job` in the order of the cockpit's jobs, `GET /job/count` with and without
 * `noRetriesLeft`), its first page kept 30 s per caller and arguments, and a write tool that
 * answered on the engine drops it for every caller (`dropOnWrite`), so the model that set a job's
 * retries reads it anew, never the row it fixed; a write the engine failed keeps it. A list at an
 * element and of an instance (#941) names the instance in every read and the element and its
 * multi-instance body apart, two searches and two counts per segment.
 */

import type { JobListData } from "@miragon/pulse-screens"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { afterEach, describe, expect, it } from "vitest"
import { createPlugin } from "../../plugin.js"
import { ENGINE_GET_SCREEN, ENGINE_SCREEN_JOBS_DATA } from "../../tool-names.js"
import { ENGINE_FAILURE, WORLD, worldReply } from "../../tools/test-support/engine-world.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  type FakeEngine,
  type FakeReply,
  type RecordedRequest,
  startFakeEngine,
} from "../../tools/test-support/fake-engine.js"

const RETRIES = `/job/${WORLD.jobId}/retries`

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** The world, whose one job without retries a retry gives three: its row and counts with it. */
function retriableWorld(options: { failing: boolean }) {
  let retried = false
  return (request: RecordedRequest) => {
    if (request.method === "PUT" && request.path === RETRIES) {
      if (options.failing) return ENGINE_FAILURE
      retried = true
      return { status: 204 }
    }
    if (request.path === "/job/count") {
      const withoutRetries = request.query.noRetriesLeft === "true"
      return { body: { count: withoutRetries && retried ? 0 : 1 } }
    }
    const reply = worldReply(request)
    if (request.path !== "/job" || !retried) return reply
    const withoutRetries = (request.body as { noRetriesLeft?: boolean }).noRetriesLeft === true
    return {
      body: withoutRetries ? [] : (reply.body as object[]).map((job) => ({ ...job, retries: 3 })),
    }
  }
}

/** The module on one engine, each call made by `user` as the MCP request info carries it. */
async function boot(
  options = { failing: false },
  reply: (request: RecordedRequest) => FakeReply = retriableWorld(options),
) {
  const engine = await startFakeEngine({}, reply)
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
  /** The model's jobs without retries as `user` reads them. */
  const jobs = async (user: string) =>
    feedPayload<{ data: JobListData }>(
      await call(user, ENGINE_GET_SCREEN, { screen: "jobs", failedOnly: true }),
    ).data
  const reads = (path: string) => engine.requests.filter((r) => r.path === path)
  return { call, jobs, reads }
}

describe("the job list on a Camunda 7 engine's wire", () => {
  it("reads the contract's search in the jobs' order and both counts, the version named", async () => {
    const { call, jobs, reads } = await boot()

    const data = await jobs("ada")
    const feed = feedPayload(await call("ada", ENGINE_SCREEN_JOBS_DATA, { failedOnly: true }))

    expect(reads("/job").map(({ method, body }) => [method, body])).toEqual([
      [
        "POST",
        {
          noRetriesLeft: true,
          sorting: [
            { sortBy: "jobRetries", sortOrder: "asc" },
            { sortBy: "jobId", sortOrder: "asc" },
          ],
        },
      ],
    ])
    expect(reads("/job/count").map(({ query }) => query)).toEqual([{}, { noRetriesLeft: "true" }])
    expect(data).toMatchObject({
      segment: "withoutRetries",
      counts: { all: 1, withoutRetries: 1 },
      next: null,
    })
    expect(data.rows).toEqual([
      expect.objectContaining({
        id: WORLD.jobId,
        instanceId: WORLD.instanceId,
        definition: expect.objectContaining({ bpmnProcessId: WORLD.key }) as unknown,
        elementId: WORLD.activityId,
        retriesLeft: 0,
        message: "card declined",
      }),
    ])
    expect(feed).toEqual(data)
  })

  it("lists a retried job no more at the next read within 30 s, the writer's and another caller's", async () => {
    const { call, jobs, reads } = await boot()
    for (const user of ["ada", "bob"]) expect((await jobs(user)).rows, user).toHaveLength(1)
    expect(await jobs("ada")).toMatchObject({ counts: { withoutRetries: 1 } })
    expect(reads("/job")).toHaveLength(2)

    await call("ada", "engine_set_job_retries", { jobId: WORLD.jobId, retries: 3 })

    for (const user of ["ada", "bob"]) {
      expect(await jobs(user), user).toMatchObject({ rows: [], counts: { withoutRetries: 0 } })
    }
    expect(reads("/job")).toHaveLength(4)
  })

  it("keeps the floor across a write the engine failed", async () => {
    const { call, jobs, reads } = await boot({ failing: true })
    const first = await jobs("ada")

    await call("ada", "engine_set_job_retries", { jobId: WORLD.jobId, retries: 3 })

    expect(reads(RETRIES)).toHaveLength(1)
    expect(await jobs("ada")).toEqual(first)
    expect(reads("/job")).toHaveLength(1)
  })
})

describe("the job list at an element and of an instance on a Camunda 7 engine's wire (#941)", () => {
  const BODY = `${WORLD.activityId}#multiInstanceBody`

  /** The world, whose one job runs at the charge: the charge's multi-instance body holds none. */
  const atTheCharge = (request: RecordedRequest): FakeReply => {
    const asked = request.method === "POST" ? (request.body as Record<string, unknown>) : {}
    if ((asked.activityId ?? request.query.activityId) === BODY) {
      return { body: request.path === "/job/count" ? { count: 0 } : [] }
    }
    return request.path === "/job/count" ? { body: { count: 1 } } : worldReply(request)
  }

  it("names the instance in every read, the element and its body apart, and the scope", async () => {
    const { call, reads } = await boot({ failing: false }, atTheCharge)
    const args = { processInstanceId: WORLD.instanceId, activityId: WORLD.activityId }

    const result = await call("ada", ENGINE_GET_SCREEN, { screen: "jobs", ...args })
    const { data } = feedPayload<{ data: JobListData }>(result)

    const sorting = [
      { sortBy: "jobRetries", sortOrder: "asc" },
      { sortBy: "jobId", sortOrder: "asc" },
    ]
    const at = (activityId: string) => ({ processInstanceId: WORLD.instanceId, activityId })
    expect(reads("/job").map(({ method, body }) => [method, body])).toEqual([
      ["POST", { ...at(WORLD.activityId), sorting }],
      ["POST", { ...at(BODY), sorting }],
    ])
    const counted = reads("/job/count").map(({ query }) => JSON.stringify(query))
    expect(counted.sort()).toEqual(
      [
        at(WORLD.activityId),
        at(BODY),
        { ...at(WORLD.activityId), noRetriesLeft: "true" },
        { ...at(BODY), noRetriesLeft: "true" },
      ]
        .map((query) => JSON.stringify(query))
        .sort(),
    )
    expect(data).toMatchObject({
      scope: { instanceId: WORLD.instanceId, elementId: WORLD.activityId },
      counts: { all: 1, withoutRetries: 1 },
      next: null,
    })
    expect(data.rows.map(({ id }) => id)).toEqual([WORLD.jobId])
  })
})
