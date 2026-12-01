import { createPageReader, type ToolCaller } from "@miragon/pulse-widget-shell/widgets"
import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"
import { connectPulse, type PulseClient } from "../scripts/pulse-client.ts"
import { PAGE_TOOLS } from "../src/page.config.ts"
import { type FakeMcpServer, startFakeMcpServer } from "./fake-mcp-server.ts"

/**
 * A server's answers as a page reads them, through the recorder's client and widget-shell's page
 * reader (its decoder: the structured content, else the first text block, JSON-read): a tool that
 * declares no output schema answers in a text block alone, and its answer may be a top-level
 * array, which structured content never is. The Pulse MCP server sends both; another server may
 * not, and the page reads it alike. Against a fake server on loopback.
 */

/** One answer of each shape: an object, and rows as a top-level array. */
const TOTALS = { open: 3, won: 12, lost: { atLeast: 2 } }
const ROWS = [
  { day: "2026-11-30", deals: 4 },
  { day: "2026-12-01", deals: 0 },
]
const [OBJECT_TOOL = ""] = PAGE_TOOLS
/** A tool of rows the server lists beside the page's, whatever the page's variant calls. */
const ARRAY_TOOL = "deals_per_day"

let fake: FakeMcpServer | undefined
let client: PulseClient | undefined

afterEach(async () => {
  await client?.close()
  await fake?.close()
  client = undefined
  fake = undefined
})

/** A reader of the page over a fake server that answers as `answerAs` says, and its client. */
async function readerOver(answerAs: "both" | "text") {
  fake = await startFakeMcpServer({
    tools: [...PAGE_TOOLS, ARRAY_TOOL],
    answerAs,
    answer: (name) => (name === ARRAY_TOOL ? ROWS : TOTALS),
  })
  client = await connectPulse({ MCP_URL: fake.url })
  const results: unknown[] = []
  const callTool: ToolCaller = async (tool, args, options) => {
    const result = await (client as PulseClient).callTool(tool, args, options)
    results.push(result)
    return result
  }
  const reader = createPageReader(callTool, { timeZone: "UTC" })
  return { reader, results }
}

describe("an answer in text alone, read through the page's reads", () => {
  it("reads an object the server sent as text only as it reads structured content", async () => {
    const text = await readerOver("text")
    await expect(text.reader.call(OBJECT_TOOL, {})).resolves.toEqual(TOTALS)
    expect(text.results).toEqual([{ content: [{ type: "text", text: JSON.stringify(TOTALS) }] }])
    await client?.close()
    await fake?.close()
    const both = await readerOver("both")
    await expect(both.reader.call(OBJECT_TOOL, {})).resolves.toEqual(TOTALS)
    expect(both.results).toMatchObject([{ structuredContent: TOTALS }])
  })

  it("reads a top-level array, which only a text block carries, even where the server sends both", async () => {
    const { reader, results } = await readerOver("both")
    await expect(reader.call(ARRAY_TOOL, {})).resolves.toEqual(ROWS)
    expect(results).toEqual([{ content: [{ type: "text", text: JSON.stringify(ROWS) }] }])
  })

  it("checks a text answer with the read's schema, typed, as it checks structured content", async () => {
    const { reader } = await readerOver("text")
    const schema = z.array(z.object({ day: z.string(), deals: z.number() }))
    const rows = await reader.call(ARRAY_TOOL, {}, { schema, asOf: () => false })
    expect(rows.map((row) => row.deals)).toEqual([4, 0])
    const wrong = z.array(z.object({ day: z.string(), won: z.number() }))
    await expect(reader.call(ARRAY_TOOL, { again: true }, { schema: wrong })).rejects.toMatchObject(
      { name: "AnswerShapeError", tool: ARRAY_TOOL },
    )
  })
})
