/**
 * A write and the floors it changes, on the wire through the module (F123, F29): after a write
 * tool answered on an engine, the statistics floor, the health floor, the process numbers' floor
 * and the model's incident list's floors (its first page, the engine screen's processes) of that
 * engine go for every caller, and so does the cause list's walk (#671 S5), so the views a widget's
 * write invalidates (`WRITE_POLICY`), `engine_process_stats`, `engine_activity_counts` and
 * `engine_get_screen`'s incidents and causes count its effect at their next read within the 30 s,
 * never the read before it. So does a write whose outcome is unknown, since its caller is told to
 * check the state before it writes again. A read and a write the engine refused keep them.
 */

import type { CauseListData, IncidentListData } from "@miragon/pulse-screens"

import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { afterEach, describe, expect, it } from "vitest"
import { createPlugin } from "../plugin.js"
import type { ActivityCountsData } from "./activity-counts-data.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_HEALTH_DATA,
  ENGINE_INCIDENTS_DATA,
  ENGINE_PROCESS_INCIDENTS_DATA,
} from "../tool-names.js"
import { ENGINE_FAILURE, WORLD, worldReply } from "../tools/test-support/engine-world.js"
import { feedPayload } from "../tools/test-support/feed-payload.js"
import {
  type FakeEngine,
  type FakeReply,
  type RecordedRequest,
  startFakeEngine,
} from "../tools/test-support/fake-engine.js"

const STATISTICS = "/process-definition/statistics"
const ELEMENT_STATISTICS = /^\/process-definition\/order:\d:d\d\/statistics$/
const RESOLVE = `/incident/${WORLD.incidentId}`

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** A proxy's own answer once it gave up on the engine, which may still apply the write. */
const PROXY_TIMEOUT: FakeReply = {
  status: 504,
  contentType: "text/html",
  body: "<html><body>504 Gateway Time-out</body></html>",
}

/**
 * The world, whose one root incident a resolve removes, its scan, counts and statistics with it,
 * whatever the resolve is answered; an engine's own failure removes nothing.
 */
function resolvableWorld(resolveAnswer: FakeReply) {
  let resolved = false
  return (request: RecordedRequest) => {
    if (request.method === "DELETE" && request.path === RESOLVE) {
      resolved = resolveAnswer !== ENGINE_FAILURE
      return resolveAnswer
    }
    const reply = worldReply(request)
    if (!resolved) return reply
    if (request.path === "/incident") return { body: [] }
    if (request.path === "/incident/count") return { body: { count: 0 } }
    if (request.path !== STATISTICS && !ELEMENT_STATISTICS.test(request.path)) return reply
    const rows = reply.body as object[]
    return { body: rows.map((row) => ({ ...row, failedJobs: 0, incidents: [] })) }
  }
}

/** The module on one engine, each call made by `user` as the MCP request info carries it. */
async function boot(resolveAnswer: FakeReply = { status: 204 }) {
  const engine = await startFakeEngine({}, resolvableWorld(resolveAnswer))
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
  const read = async <T>(user: string, name: string, args?: Record<string, unknown>) =>
    feedPayload<T>(await call(user, name, args))
  const health = (user: string) =>
    read<{ status: string; summary: { totalIncidents: number } }>(user, ENGINE_HEALTH_DATA)
  /** What the views a resolve invalidates count, as `user` reads them. */
  const counts = async (user: string) => ({
    health: await health(user),
    overview: (
      await read<{ summary: { totalIncidents: number } }>(user, ENGINE_COCKPIT_OVERVIEW_DATA)
    ).summary.totalIncidents,
    incidents: (await read<{ totalCount: number }>(user, ENGINE_INCIDENTS_DATA)).totalCount,
    process: (
      await read<{ incidentCount: number }>(user, ENGINE_PROCESS_INCIDENTS_DATA, {
        processDefinitionKey: WORLD.key,
      })
    ).incidentCount,
    numbers: (
      await read<{ now: { incidents: number } }>(user, "engine_process_stats", {
        processDefinitionKey: WORLD.key,
        bucket: "day",
      })
    ).now.incidents,
  })
  /** The model's incident list as `user` reads it: its rows' ids and the processes' sum. */
  const incidentList = async (user: string) => {
    const form = await read<{ data: IncidentListData }>(user, ENGINE_GET_SCREEN, {
      screen: "incidents",
    })
    return { rows: form.data.rows.map(({ id }) => id), totals: form.data.totals }
  }
  /** The model's cause list as `user` reads it: its causes' places and counts, and the sum. */
  const causeList = async (user: string) => {
    const form = await read<{ data: CauseListData }>(user, ENGINE_GET_SCREEN, { screen: "causes" })
    const groups = (form.data.groups ?? []).map(({ elementId, count }) => [elementId, count])
    return { groups, incidents: form.data.totals?.incidents }
  }
  /** The root incidents `engine_activity_counts` counts at the process's elements, as `user` reads them. */
  const elementIncidents = async (user: string) => {
    const { activities } = await read<ActivityCountsData>(user, "engine_activity_counts", {
      processDefinitionKey: WORLD.key,
    })
    return activities.reduce((sum, { incidents }) => sum + incidents, 0)
  }
  const reads = (path: string) => engine.requests.filter((r) => r.path === path).length
  return { call, health, counts, incidentList, causeList, elementIncidents, reads }
}

const resolve = { incidentId: WORLD.incidentId }

describe("a write drops its engine's statistics, health, process numbers and incident list floors", () => {
  it("counts a resolve at the next read within 30 s, the writer's and another caller's", async () => {
    const { call, counts, reads } = await boot()
    const before = await counts("ada")
    expect(before.health).toMatchObject({ status: "warning", summary: { totalIncidents: 1 } })
    expect([before.overview, before.incidents, before.process, before.numbers]).toEqual([
      1, 1, 1, 1,
    ])
    expect((await counts("bob")).health.status).toBe("warning")
    expect(reads(STATISTICS)).toBe(2)

    await call("ada", "engine_resolve_incident", resolve)
    expect(reads(RESOLVE)).toBe(1)

    for (const user of ["ada", "bob"]) {
      const after = await counts(user)
      expect(after.health, user).toMatchObject({ status: "ok", summary: { totalIncidents: 0 } })
      expect([after.overview, after.incidents, after.process, after.numbers], user).toEqual([
        0, 0, 0, 0,
      ])
    }
    // One read after the write per caller: every view of each shares it again.
    expect(reads(STATISTICS)).toBe(4)
  })

  it("lists a resolved incident no more at the model's next incident list within 30 s, the writer's and another caller's", async () => {
    const { call, incidentList, reads } = await boot()
    const before = { rows: [WORLD.incidentId], totals: { processes: 1, incidents: 1 } }
    for (const user of ["ada", "bob"]) expect(await incidentList(user), user).toEqual(before)
    expect(await incidentList("ada")).toEqual(before)
    expect(reads("/incident")).toBe(2)

    await call("ada", "engine_resolve_incident", resolve)

    const after = { rows: [], totals: { processes: 0, incidents: 0 } }
    for (const user of ["ada", "bob"]) expect(await incidentList(user), user).toEqual(after)
    expect(reads("/incident")).toBe(4)
  })

  it("groups a resolved incident no more at the model's next cause list within 30 s, the writer's and another caller's", async () => {
    const { call, causeList, reads } = await boot()
    const before = { groups: [[WORLD.activityId, 1]], incidents: 1 }
    for (const user of ["ada", "bob"]) expect(await causeList(user), user).toEqual(before)
    expect(await causeList("ada")).toEqual(before)
    expect(reads("/incident")).toBe(2)

    await call("ada", "engine_resolve_incident", resolve)

    const after = { groups: [], incidents: 0 }
    for (const user of ["ada", "bob"]) expect(await causeList(user), user).toEqual(after)
    expect(reads("/incident")).toBe(4)
  })

  it("counts a resolve at the model's next counts per element within 30 s, the writer's and another caller's", async () => {
    const { call, elementIncidents, reads } = await boot()
    for (const user of ["ada", "bob"]) expect(await elementIncidents(user), user).toBe(1)
    expect(await elementIncidents("ada")).toBe(1)
    const versions = reads("/process-definition")

    await call("ada", "engine_resolve_incident", resolve)

    for (const user of ["ada", "bob"]) expect(await elementIncidents(user), user).toBe(0)
    expect(await elementIncidents("ada")).toBe(0)
    expect(reads("/process-definition")).toBe(2 * versions)
  })

  it("counts a resolve that applied behind a proxy's 504 at the next read, the writer's and another caller's", async () => {
    const { call, counts, incidentList, causeList } = await boot(PROXY_TIMEOUT)
    for (const user of ["ada", "bob"]) {
      expect((await counts(user)).health.status, user).toBe("warning")
      expect((await incidentList(user)).rows, user).toEqual([WORLD.incidentId])
      expect((await causeList(user)).incidents, user).toBe(1)
    }

    const answer = await call("ada", "engine_resolve_incident", resolve)
    expect(answer).toMatchObject({ isError: true })
    expect(JSON.stringify(answer)).toContain("may still have been applied")

    for (const user of ["ada", "bob"]) {
      const after = await counts(user)
      expect(after.health, user).toMatchObject({ status: "ok", summary: { totalIncidents: 0 } })
      expect([after.overview, after.incidents, after.process, after.numbers], user).toEqual([
        0, 0, 0, 0,
      ])
      expect((await incidentList(user)).rows, user).toEqual([])
      expect((await causeList(user)).incidents, user).toBe(0)
    }
  })

  it("keeps the floors across a read tool and a write the engine failed", async () => {
    const { call, health, reads } = await boot(ENGINE_FAILURE)
    const first = await health("ada")
    await call("ada", "engine_list_incidents")
    await call("ada", "engine_resolve_incident", resolve)
    expect(reads(RESOLVE)).toBe(1)
    expect(await health("ada")).toEqual(first)
    expect(reads(STATISTICS)).toBe(1)
    expect(reads("/incident")).toBe(2)
  })
})
