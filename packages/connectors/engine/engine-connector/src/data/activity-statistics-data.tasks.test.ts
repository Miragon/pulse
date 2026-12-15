import { afterEach, describe, expect, it, vi } from "vitest"
import { dropAfterWrite, engineClientKey } from "../lib/engine/per-engine.js"
import {
  clientFor,
  startFakeEngine,
  type FakeEngine,
  type FakeRoutes,
  type RecordedRequest,
} from "../tools/test-support/fake-engine.js"
import type { ActivityStatisticsData } from "../view-models.js"
import { buildActivityCountsData } from "./activity-counts-data.js"
import { buildActivityStatisticsData } from "./activity-statistics-data.js"

// #941, the owner's call 3: Camunda 7's process flow shows each element's open user tasks in
// "Running", the column a cluster's flow shows (#841 U3), counted by `engine_activity_counts`' one
// rule: one count in the process's runs where a user task (or an element the diagram cannot tell)
// holds a token, 0 without a read elsewhere, null for every element where a count failed. Fixture:
// `claim` v2 waits at its user task `review` (three tokens, three tasks) and its service task `pay`
// (two); v1 holds a token at `legacyCheck`, which v2's diagram does not draw.

const engines: FakeEngine[] = []
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

const KEY = "claim"
const V1 = "claim:1:c1"
const V2 = "claim:2:c2"
const XML =
  '<definitions><process id="claim"><userTask id="review" name="Review claim"/><serviceTask id="pay" name="Pay"/></process></definitions>'

/** The open tasks the engine holds per element of the key's runs. */
const TASKS: Record<string, number> = { review: 3, legacyCheck: 1 }

/** A version of the key, in `tenantId` where one is named. */
const version = (id: string, n: number, tenantId: string | null = null) => ({
  id,
  key: KEY,
  name: "Claim",
  version: n,
  tenantId,
})

function routes(overrides: FakeRoutes = {}): FakeRoutes {
  return {
    "GET /process-definition": (r: RecordedRequest) => ({
      body: r.query.latestVersion ? [version(V2, 2)] : [version(V2, 2), version(V1, 1)],
    }),
    [`GET /process-definition/${V1}/statistics`]: {
      body: [{ id: "legacyCheck", instances: 1, failedJobs: 0, incidents: [] }],
    },
    [`GET /process-definition/${V2}/statistics`]: {
      body: [
        { id: "review", instances: 3, failedJobs: 0, incidents: [] },
        { id: "pay", instances: 2, failedJobs: 0, incidents: [] },
      ],
    },
    [`GET /process-definition/${V2}/xml`]: { body: { id: V2, bpmn20Xml: XML } },
    "GET /task/count": (r: RecordedRequest) => ({
      body: { count: TASKS[r.query.taskDefinitionKey ?? ""] ?? 0 },
    }),
    ...overrides,
  }
}

async function engineWith(overrides?: FakeRoutes) {
  const engine = await startFakeEngine(routes(overrides), { body: [] })
  engines.push(engine)
  const client = clientFor(engine)
  const running = async (tenantId?: string) =>
    (await buildActivityStatisticsData(client, {
      processDefinitionKey: KEY,
      ...(tenantId === undefined ? {} : { tenantId }),
      source: "runtime",
    })) as ActivityStatisticsData
  const counts = (path: string) => engine.requests.filter((r) => r.path === path)
  return { engine, client, running, counts }
}

/** Each row's open tasks by its element. */
const openTasksOf = (rows: readonly { activityId: string; openTasks: number | null }[]) =>
  Object.fromEntries(rows.map(({ activityId, openTasks }) => [activityId, openTasks]))

describe("Running's open user tasks (#941)", () => {
  it("counts them where a token may wait for one, as engine_activity_counts does", async () => {
    const { client, running, counts } = await engineWith()

    const data = await running()
    expect(openTasksOf(data.activities)).toEqual({ review: 3, pay: 0, legacyCheck: 1 })
    // One count each at the user task and at the element v2's diagram does not draw, in the key's
    // runs; the service task none; no oldest, which the column does not show.
    expect(counts("/task/count").map((r) => r.query)).toEqual(
      expect.arrayContaining([
        { processDefinitionKey: KEY, taskDefinitionKey: "review" },
        { processDefinitionKey: KEY, taskDefinitionKey: "legacyCheck" },
      ]),
    )
    expect(counts("/task/count")).toHaveLength(2)
    expect(counts("/task")).toEqual([])

    const tool = await buildActivityCountsData(client, "fake", { processDefinitionKey: KEY })
    expect(openTasksOf(data.activities)).toEqual(openTasksOf(tool.activities))
  })

  it("counts every element with a token where the diagram is unread", async () => {
    const { running, counts } = await engineWith({
      [`GET /process-definition/${V2}/xml`]: { status: 500, body: { message: "db down" } },
    })

    const data = await running()
    expect(openTasksOf(data.activities)).toEqual({ review: 3, pay: 0, legacyCheck: 1 })
    expect(counts("/task/count")).toHaveLength(3)
  })

  it("narrows the count to the process's tenant where its key is in others too", async () => {
    const { running, counts } = await engineWith({
      "GET /process-definition": {
        body: [version(V2, 2, "south"), version(V1, 1, "north")],
      },
    })

    await running("south")
    expect(counts("/task/count").map((r) => r.query)).toEqual([
      { processDefinitionKey: KEY, tenantIdIn: "south", taskDefinitionKey: "review" },
    ])
  })

  it("leaves every element's unknown where a count fails, the other counts as read", async () => {
    const { running, counts } = await engineWith({
      "GET /task/count": (r: RecordedRequest) =>
        r.query.taskDefinitionKey === "review"
          ? { status: 500, body: { type: "ProcessEngineException", message: "db down" } }
          : { body: { count: 1 } },
    })

    const data = await running()
    expect(openTasksOf(data.activities)).toEqual({ review: null, pay: null, legacyCheck: null })
    expect(data.activities.map(({ activityId, running: tokens }) => [activityId, tokens])).toEqual([
      ["review", 3],
      ["pay", 2],
      ["legacyCheck", 1],
    ])
    // A failed count is kept for no one: the next read counts anew.
    const sent = counts("/task/count").length
    await running()
    expect(counts("/task/count").length).toBeGreaterThan(sent)
  })

  it("keeps the counts 30 s per caller, as the element counts beside them, and reads anew after a write", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 12, 9, 0) })
    const { client, running, counts } = await engineWith()

    await running()
    expect(counts("/task/count")).toHaveLength(2)

    vi.setSystemTime(Date.UTC(2026, 11, 12, 9, 0, 29))
    await running()
    expect(counts("/task/count")).toHaveLength(2)

    dropAfterWrite(engineClientKey(client))
    await running()
    expect(counts("/task/count")).toHaveLength(4)

    vi.setSystemTime(Date.UTC(2026, 11, 12, 9, 1))
    await running()
    expect(counts("/task/count")).toHaveLength(6)
  })
})
