/**
 * Which build of a board is final, where the record of its reads alone would keep it: one that took
 * an answer an earlier build read is built again over the floors of its reads, so a lower bound,
 * which no floor keeps, is counted anew on each call, and one whose read found a resource gone since
 * asks for it again. And a diagram the count of its elements failed to read is asked for once more,
 * by the tile that draws it.
 */

import { BoardParser } from "@miragon/pulse-board"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { EngineBoard } from "../board-files.js"
import { createC8Connection } from "../lib/engine/c8-connection.js"
import { c8RuntimeOf } from "../lib/engine/engine-runtime.js"
import { missing } from "../lib/engine/floor.test-support.js"
import {
  type Answer,
  c8Platform,
  CLUSTER,
  json,
  problem,
} from "../lib/engine/test-support/c8-platform.js"
import { cachedBoardData } from "./board-data.js"
import { clusterOf, worldRuntime } from "./cluster-incidents.test-support.js"

afterEach(() => {
  vi.useRealTimers()
})

/** The board `id` over the cluster `c8` with the one widget `widget`. */
function boardOf(id: string, widget: object): EngineBoard {
  const parsed = BoardParser.parse(
    JSON.stringify({ title: id, engines: ["c8"], rows: [{ row: [widget] }] }),
  )
  if (!("board" in parsed)) throw new Error(JSON.stringify(parsed.problems))
  return { id, file: `${id}.board.json`, board: parsed.board, notes: [] }
}

const COUNTER = { widget: "counter", props: { filter: { process: "pulse-order" } } }
const DIAGRAM = { widget: "processDiagram", props: { process: "pulse-order" } }

/** The boards of the kit's world as a cluster, `patch` over it. */
function boardsOver(patch: Partial<ProcessRuntime>) {
  const { engine } = clusterOf(() => worldRuntime(patch))
  return (board: EngineBoard) => cachedBoardData(board, () => engine)
}

describe("a build of a board", () => {
  it("that took an earlier build's answers counts a lower bound anew on each call", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const countInstances = vi.fn(async () => ({ count: 10_000, atLeast: true as const }))
    const read = boardsOver({ countInstances })
    const [orders, stock] = [boardOf("orders", COUNTER), boardOf("stock", COUNTER)]

    const { asOf } = await read(orders)
    await read(orders)
    expect(countInstances).toHaveBeenCalledTimes(1)

    vi.setSystemTime(Date.now() + 1_000)
    expect((await read(stock)).asOf).toBe(asOf)
    await read(stock)
    expect(countInstances).toHaveBeenCalledTimes(3)
  })

  it("whose version is gone since asks for its statistics again", async () => {
    const getElementStatistics = vi.fn(missing)
    const read = boardsOver({ getElementStatistics })
    const board = boardOf("orders", DIAGRAM)

    expect((await read(board)).rows[0]?.[0]).not.toHaveProperty("badges")
    await read(board)
    expect(getElementStatistics).toHaveBeenCalledTimes(2)
  })
})

/** A page of a search that holds every one of `items`. */
const page = (...items: readonly unknown[]) =>
  json({ items, page: { totalItems: items.length, hasMoreTotalItems: false } })

const PULSE_ORDER = {
  processDefinitionKey: "100",
  processDefinitionId: "pulse-order",
  name: "Order fulfillment",
  resourceName: "pulse-order.bpmn",
  version: 1,
  versionTag: null,
  tenantId: "<default>",
}

describe("a diagram whose read fails while the count of its elements waits on it", () => {
  it("is asked for once more", async () => {
    const xml: Answer = async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
      return problem(500, "INTERNAL", "boom")
    }
    const platform = c8Platform({
      "GET /v2/topology": () => json({ gatewayVersion: "8.10.9", brokers: [] }),
      "POST /v2/process-definitions/search": () => page(PULSE_ORDER),
      "POST /v2/process-definitions/statistics/process-instances": () => page(),
      "POST /v2/process-definitions/100/statistics/element-instances": () =>
        page({ elementId: "pay", active: 1, incidents: 1, completed: 0, canceled: 0 }),
      "GET /v2/process-definitions/100/xml": xml,
    })
    const none = { type: "none" } as const
    const runtime = c8RuntimeOf(
      createC8Connection({ id: "c8", baseUrl: CLUSTER }, none, {}, platform),
    )
    const { engine } = clusterOf(() => runtime())

    await cachedBoardData(boardOf("orders", DIAGRAM), () => engine)

    const sent = platform.sent.filter(({ path }) => path.endsWith("/xml"))
    expect(sent).toHaveLength(2)
  })
})
