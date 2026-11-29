import { describe, expect, it } from "vitest"
import type { ToolCaller } from "../browser-view-host.js"
import { createTestQueryClient } from "../test-view-host.js"
import { readerOf } from "./page-reader.js"

/**
 * When the server read an answer, as a page's read hears it (`onAsOf`) for the bar's freshness: a
 * screen's form (`engine_get_screen`, `{ formatVersion, data: { asOf } }`) dates its numbers inside
 * the form, so a form the server kept on its floor shows the read it kept, never the call's end;
 * a form's time is never later than the call's end; an answer's own `asOf` comes first, as a
 * board's form names it. Plain Node, as the mutation run reads it.
 */

const NOW = Date.parse("2026-11-25T10:00:00.000Z")
const KEPT = "2026-11-25T09:59:25.000Z"
const AHEAD = "2026-11-25T10:00:40.000Z"
const BOARD = "2026-11-25T09:58:00.000Z"

/** The answers by tool, as their structured data. */
const ANSWERS: Record<string, unknown> = {
  screen: { screen: "process", formatVersion: 1, data: { asOf: KEPT, versions: [] } },
  ahead: { screen: "process", formatVersion: 1, data: { asOf: AHEAD } },
  board: { board: "b", formatVersion: 1, asOf: BOARD, data: { asOf: KEPT, tiles: [] } },
  boardOnly: { board: "b", formatVersion: 1, asOf: BOARD, data: { tiles: [] } },
  noVersion: { data: { asOf: KEPT } },
  textVersion: { formatVersion: "1", data: { asOf: KEPT } },
  nullForm: { formatVersion: 1, data: null },
  noForm: { formatVersion: 1 },
  badForm: { formatVersion: 1, data: { asOf: "this morning" } },
}

/** The times `tools`' answers tell a run, one reader over one client, each tool called in turn. */
async function heard(...tools: string[]): Promise<number[]> {
  const callTool: ToolCaller = async (tool) => ({ structuredContent: ANSWERS[tool] })
  const seen: number[] = []
  const read = readerOf(callTool, createTestQueryClient(), {
    timeZone: "UTC",
    now: () => new Date(NOW),
    onAsOf: (at) => seen.push(at),
  })
  for (const tool of tools) await read.call(tool)
  return seen
}

describe("a page's read: when the server read a form", () => {
  it("tells a screen's form's asOf, a kept answer's too, so the bar shows the read the server kept", async () => {
    expect(await heard("screen", "screen")).toEqual([Date.parse(KEPT), Date.parse(KEPT)])
  })

  it("tells the call's end for a form dated after it: a server clock ahead of the page's", async () => {
    expect(await heard("ahead")).toEqual([NOW])
  })

  it("tells an answer's own asOf before its form's, as a board's form names it", async () => {
    expect(await heard("board", "boardOnly")).toEqual([Date.parse(BOARD), Date.parse(BOARD)])
  })

  it("tells nothing of data that is no form, of a form without a time, or of one it cannot read", async () => {
    expect(await heard("noVersion", "textVersion", "nullForm", "noForm", "badForm")).toEqual([])
  })
})
