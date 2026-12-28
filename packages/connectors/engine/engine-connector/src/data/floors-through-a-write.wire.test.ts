/**
 * The floors that keep their 30 s through a write on their engine (`outlivesWrites` of
 * lib/engine/floor.ts), by name, on the wire through the module: what each answers is asked again
 * after a write tool answered, and nothing is sent. A floor that names no word goes with a write, so
 * one that forgets the word fails here, and one that says it unasked in
 * lib/engine/ageless-floors.test.ts. Which floors do is a decision
 * (this package's AGENTS.md, Expensive reads); what the engine says it is, the engine screen's other
 * part, is edge-views.test.ts's. What is read after the write over such a floor is as old as it, so
 * it names a time before the write.
 */

import { BoardParser } from "@miragon/pulse-board"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { BoardFiles } from "../board-files.js"
import { createPlugin } from "../plugin.js"
import {
  ENGINE_ACTIVITY_STATISTICS_DATA,
  ENGINE_BOARD_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_SCREEN_FIND_DATA,
  ENGINE_SCREEN_INSTANCES_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_VARIABLE_NAMES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
} from "../tool-names.js"
import { WORLD, worldReply } from "../tools/test-support/engine-world.js"
import { type FakeEngine, startFakeEngine } from "../tools/test-support/fake-engine.js"
import { feedPayload } from "../tools/test-support/feed-payload.js"

const engines: FakeEngine[] = []
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** As many widgets as a board holds, which take all six reads of board-floor.ts, one of them 9 times. */
const WIDGETS = [
  { widget: "processDiagram", props: { process: WORLD.key } },
  { widget: "instanceList", props: { filter: { process: WORLD.key } } },
  { widget: "incidentList" },
  ...Array.from({ length: 9 }, (_, nth) => ({
    widget: "counter",
    props: { filter: { process: `${WORLD.key}-${String(nth)}` } },
  })),
]

/** The board files of the module: two boards of the same widgets over the engine. */
function boardFiles(): BoardFiles {
  const rows = WIDGETS.map((widget) => ({ row: [widget] }))
  const parsed = BoardParser.parse(JSON.stringify({ title: "Orders", engines: ["fake"], rows }))
  if (!("board" in parsed)) return expect.fail(JSON.stringify(parsed.problems))
  const { board } = parsed
  const boards = ["orders", "stock"].map((id) => ({
    id,
    file: `${id}.board.json`,
    board,
    notes: [],
  }))
  return { boards, refused: [] }
}

/** The module on the world, whose history holds 1 of its 3 running instances, called by Ada. */
async function boot() {
  const engine = await startFakeEngine({}, (request) =>
    request.method === "DELETE" ? { status: 204 } : worldReply(request),
  )
  engines.push(engine)
  const recording = recordingModuleServer()
  createPlugin({
    engines: [{ id: "fake", baseUrl: engine.baseUrl }],
    toolset: "operations",
    boards: boardFiles(),
  }).register(recording.server)
  const call = async (name: string, args: Record<string, unknown>, authUserId = "ada") => {
    const answer = await runWithMcpRequestInfo({ authUserId }, () =>
      recording.tool(name).call(args),
    )
    expect((answer as { isError?: boolean }).isError, JSON.stringify(answer)).not.toBe(true)
    return answer
  }
  /** The requests `ask` sends. */
  const sentBy = async (ask: () => Promise<unknown>) => {
    const before = engine.requests.length
    await ask()
    return engine.requests.slice(before).map(({ method, path }) => `${method} ${path}`)
  }
  const write = () => call("engine_resolve_incident", { incidentId: WORLD.incidentId })
  return { call, sentBy, write }
}

describe("a floor that outlives a write", () => {
  it.each<[string, string, Record<string, unknown>]>([
    ["the process screen", ENGINE_SCREEN_PROCESS_DATA, { process: WORLD.key }],
    [
      "a version's instance list",
      ENGINE_SCREEN_INSTANCES_DATA,
      { definitionId: WORLD.latestDefinitionId, scope: "running" },
    ],
    [
      "the engine's instance list and its history's gap",
      ENGINE_GET_SCREEN,
      { screen: "instances", scope: "running" },
    ],
    [
      "a process's instance list and its history's gap",
      ENGINE_GET_SCREEN,
      { screen: "instances", scope: "running", processDefinitionKey: WORLD.key },
    ],
    [
      "a version's variable names",
      ENGINE_SCREEN_VARIABLE_NAMES_DATA,
      { definitionId: WORLD.latestDefinitionId },
    ],
    [
      "the search, its history's gap and its running instances",
      ENGINE_SCREEN_FIND_DATA,
      { text: "B-1" },
    ],
    ["the web app's verdict", ENGINE_SCREEN_VERDICT_DATA, {}],
    [
      "the process flow's Throughput",
      ENGINE_ACTIVITY_STATISTICS_DATA,
      { processDefinitionKey: WORLD.key, source: "history" },
    ],
    ["a board", ENGINE_BOARD_DATA, { board: "orders" }],
  ])("keeps %s", async (_what, name, args) => {
    const { call, sentBy, write } = await boot()
    const ask = () => call(name, args)
    expect(await sentBy(ask)).not.toEqual([])
    expect(await sentBy(write)).toContain(`DELETE /incident/${WORLD.incidentId}`)

    expect(await sentBy(ask)).toEqual([])
  })

  it("keeps each read of a board beside its build, whoever read one since: a board alike sends none", async () => {
    const { call, sentBy, write } = await boot()
    const ask = (board: string, user?: string) => () => call(ENGINE_BOARD_DATA, { board }, user)
    const read = await sentBy(ask("orders"))
    expect(await sentBy(ask("orders", "bob"))).toHaveLength(read.length)
    await write()

    expect(await sentBy(ask("stock"))).toEqual([])
  })
})

describe("what is read after a write over a floor that outlives it", () => {
  const list = { screen: "instances" }

  it.each<[string, string, Record<string, unknown>, Record<string, unknown>]>([
    [
      "another of the engine's instance lists, over its history's gap",
      ENGINE_GET_SCREEN,
      { ...list, scope: "running" },
      { ...list, scope: "withIncident" },
    ],
    [
      "a search of another text, over its history's gap",
      ENGINE_SCREEN_FIND_DATA,
      { text: "B-1" },
      { text: "B-2" },
    ],
  ])("is as old as that floor: %s", async (_what, name, before, after) => {
    const began = Date.parse("2026-12-01T09:00:00.000Z")
    vi.useFakeTimers({ toFake: ["Date"], now: began })
    const { call, sentBy, write } = await boot()
    await call(name, before)
    vi.setSystemTime(began + 10_000)
    await write()

    vi.setSystemTime(began + 12_000)
    const read: { asOf?: string; data?: { asOf: string } } = {}
    expect(
      await sentBy(async () => Object.assign(read, feedPayload(await call(name, after)))),
    ).not.toEqual([])
    expect((read.data ?? read).asOf).toBe(new Date(began).toISOString())
  })
})
