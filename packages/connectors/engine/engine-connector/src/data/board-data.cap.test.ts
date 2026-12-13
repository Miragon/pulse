/**
 * A board over a Camunda 8 cluster past 10,000 processes with running instances (Q1 of #941), on
 * Camunda 8's wire over a platform of the test's: the cluster's list of processes fails at its cap,
 * so the board shows the cluster without its totals and is not kept, and the failure stays on the
 * board's floor of the list for its 30 s, so a build within them sends none of the statistics' 20
 * pages again; past them it reads them anew.
 */

import { BoardParser } from "@miragon/pulse-board"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { EngineBoard } from "../board-files.js"
import { createC8Connection } from "../lib/engine/c8-connection.js"
import { c8RuntimeOf } from "../lib/engine/engine-runtime.js"
import { createEngineRegistry, resolveRuntimeEngine } from "../lib/engine/resolve-engine.js"
import { c8Platform, CLUSTER, json } from "../lib/engine/test-support/c8-platform.js"
import { cachedBoardData } from "./board-data.js"
import { BOARD_FLOOR_MS } from "./board-floor.js"

const STATISTICS = "/v2/process-definitions/statistics/process-instances"

/** A page of a search: `items` of `totalItems`. */
const page = (items: readonly unknown[], totalItems = items.length) =>
  json({ items, page: { totalItems, hasMoreTotalItems: false } })

/** The page of 500 at the request's `from` of the statistics of 10,001 processes, one running each. */
function statisticsPage({ body }: { readonly body: string }) {
  const { from } = (JSON.parse(body) as { page: { from: number } }).page
  const rows = Array.from({ length: 500 }, (_, row) => ({
    processDefinitionId: `pulse-process-${String(from + row)}`,
    tenantId: "<default>",
    activeInstancesWithoutIncidentCount: 1,
    activeInstancesWithIncidentCount: 0,
  }))
  return page(rows, 10_001)
}

/** A board of the cluster's open incidents. */
function incidentsBoard(): EngineBoard {
  const parsed = BoardParser.parse(
    JSON.stringify({
      title: "Incidents",
      engines: ["cluster"],
      rows: [{ row: [{ widget: "incidentList" }] }],
    }),
  )
  if (!("board" in parsed)) throw new Error(JSON.stringify(parsed.problems))
  return { id: "incidents", file: "incidents.board.json", board: parsed.board, notes: [] }
}

/** The cluster past the cap as the server resolves it, each request it was sent noted. */
function clusterPastTheCap() {
  const platform = c8Platform({
    "GET /v2/topology": () => json({ gatewayVersion: "8.10.9" }),
    "POST /v2/process-definitions/search": () => page([]),
    [`POST ${STATISTICS}`]: statisticsPage,
    "POST /v2/incidents/search": () => page([]),
  })
  const connection = createC8Connection(
    { id: "cluster", baseUrl: CLUSTER },
    { type: "none" },
    {},
    platform,
  )
  const registry = createEngineRegistry(
    [{ id: "cluster", baseUrl: CLUSTER, flavor: "camunda8" }],
    () => {
      throw new Error("a contract engine has no client")
    },
    { contractRuntime: () => c8RuntimeOf(connection) },
  )
  const build = () =>
    cachedBoardData(incidentsBoard(), (name) => resolveRuntimeEngine(name, registry))
  const statistics = () => platform.sent.filter(({ path }) => path === STATISTICS).length
  return { build, statistics }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("a board over a cluster past 10,000 processes", () => {
  it("finds the list's failure on its floor for 30 s and sends none of the 20 pages within them", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { build, statistics } = clusterPastTheCap()

    const first = await build()
    expect(first.engines).toEqual([expect.objectContaining({ name: "cluster", state: "ready" })])
    expect(first.engines[0]).not.toHaveProperty("totals")
    expect(statistics()).toBe(20)

    await build()
    expect(statistics()).toBe(20)

    vi.setSystemTime(Date.now() + BOARD_FLOOR_MS)
    await build()
    expect(statistics()).toBe(40)
  })
})
