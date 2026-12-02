import { describe, expect, it, vi } from "vitest"
import type { ToolResult } from "../protocol/tool-result.js"
import type { ToolCaller } from "./browser-view-host.js"
import { PageCallError } from "./page-reads/page-call-error.js"
import { createPageReader } from "./page-reads/page-reader.js"
import { recordToolCalls } from "./record-tool-calls.js"
import { playRecording, type ToolRecording } from "./recording.js"

/**
 * A page that reads several connections records and replays each on its own terms
 * (`connectors`): each connection's reads keep its answers, its declared tools and failures hold
 * its calls, one tool on two connections stays two answers; and a recording made before the
 * option replays as it did, with it or without it.
 */

const stats = { structuredContent: { asOf: "2026-11-25T09:00:00.000Z", running: 3 } }
const crm = { structuredContent: { accounts: 2 } }
const shop = { structuredContent: { accounts: 5 } }

/** A recording as one was written before `connectors` came: the CRM's call names its connection. */
const EARLIER: ToolRecording = JSON.parse(
  JSON.stringify({
    asOf: "2026-11-25T09:00:00.000Z",
    timeZone: "Europe/Berlin",
    calls: [
      { tool: "crm_accounts", arguments: {}, connector: "Acme CRM", result: crm },
      { tool: "crm_accounts", arguments: {}, connector: "Shop", result: shop },
      { tool: "engine_process_stats", arguments: { key: "a" }, result: stats },
    ],
  }),
) as ToolRecording

/** Each answer, or the refusal's code, of the calls a page of two connections makes. */
async function answersOf(callTool: ToolCaller): Promise<unknown[]> {
  const calls: [string, string | undefined][] = [
    ["engine_process_stats", undefined],
    ["engine_process_stats", "Pulse"],
    ["crm_accounts", "Acme CRM"],
    ["crm_accounts", "Shop"],
    ["crm_accounts", undefined],
  ]
  return Promise.all(
    calls.map(([tool, connector]) =>
      callTool(tool, tool === "crm_accounts" ? {} : { key: "a" }, { connector }).then(
        (answer) => answer,
        (error: unknown) => (error instanceof PageCallError ? error.code : error),
      ),
    ),
  )
}

describe("playRecording, a connection at a time", () => {
  it("replays a recording made before connectors as it did, with them or without", async () => {
    const before = await answersOf(playRecording(EARLIER, { connector: "Pulse" }).callTool)
    expect(before[0]).toEqual(stats)
    expect(before[1]).toEqual(stats)
    expect(before.slice(2, 4)).toEqual([crm, shop])
    expect((before[4] as ToolResult).isError).toBe(true)
    const named = playRecording(EARLIER, {
      connector: "Pulse",
      connectors: { "Acme CRM": {}, Shop: { tools: ["crm_accounts"] } },
    })
    expect(await answersOf(named.callTool)).toEqual(before)
  })

  it("holds each connection to its own declared tools and failures, the others to the options' own", async () => {
    const { callTool } = playRecording(EARLIER, {
      connector: "Pulse",
      tools: ["engine_process_stats"],
      fail: ["engine_process_stats"],
      connectors: { "Acme CRM": { tools: ["crm_accounts"], fail: ["needs_reauth"] } },
    })
    const [own, ownByName, refused, other, undeclared] = await answersOf(callTool)
    // The page's own fails its tool with a server's error, whether a call names it or not.
    for (const answer of [own, ownByName]) {
      expect((answer as ToolResult).content?.[0]?.text).toBe(
        "[503 ServiceUnavailable] The recording fails engine_process_stats.",
      )
    }
    expect(refused).toBe("needs_reauth")
    // Shop has no entry: the options' own declared tools hold for it, as before.
    expect(other).toBe("not_allowed")
    expect(undeclared).toBe("not_allowed")
    await expect(callTool("crm_accounts", {}, { connector: "Acme CRM" })).rejects.toMatchObject({
      code: "needs_reauth",
      tool: "crm_accounts",
      connector: "Acme CRM",
    })
    await expect(
      callTool("engine_process_stats", { key: "a" }, { connector: "Acme CRM" }),
    ).rejects.toMatchObject({ code: "not_allowed", connector: "Acme CRM" })
  })

  it("takes an entry of the page's own connection for its calls that name none", async () => {
    const { callTool } = playRecording(EARLIER, {
      connector: "Pulse",
      fail: ["unavailable"],
      connectors: { Pulse: { fail: [] } },
    })
    expect(await callTool("engine_process_stats", { key: "a" })).toEqual(stats)
    await expect(callTool("crm_accounts", {}, { connector: "Shop" })).rejects.toMatchObject({
      code: "unavailable",
      connector: "Shop",
    })
  })
})

describe("recordToolCalls, a connection at a time", () => {
  /** A server per connection, each answering with its own name. */
  const live = vi.fn<ToolCaller>(async (tool, args, options) => ({
    structuredContent: { tool, at: options?.connector ?? "own", secret: "s", args },
  }))

  it("keeps each connection's answers as its own reads say, the page's own by reads", async () => {
    const recorder = recordToolCalls(live, {
      reads: { crm_accounts: { paths: ["at", "args"] } },
      connectors: {
        "Acme CRM": { reads: { crm_accounts: { paths: ["at"] } } },
        Shop: { reads: { crm_accounts: { paths: ["tool", "missing"] } } },
      },
    })
    const reader = createPageReader(recorder.callTool)
    await reader.call("crm_accounts", {})
    await reader.call("crm_accounts", {}, { connector: "Acme CRM" })
    await reader.call("crm_accounts", {}, { connector: "Shop" })
    // A connection without an entry is kept as the page's own reads say, as before.
    await reader.call("crm_accounts", {}, { connector: "Other" })
    expect(recorder.calls.map(({ connector, result }) => [connector, result])).toEqual([
      [undefined, { structuredContent: { at: "own", args: {} } }],
      ["Acme CRM", { structuredContent: { at: "Acme CRM" } }],
      ["Shop", { structuredContent: { tool: "crm_accounts" } }],
      ["Other", { structuredContent: { at: "Other", args: {} } }],
    ])
    expect(recorder.lacking).toEqual([{ tool: "crm_accounts", connector: "Shop", path: "missing" }])
  })

  it("refuses a call a connection's reads do not name before it is made, naming the connection", async () => {
    live.mockClear()
    const { callTool, calls } = recordToolCalls(live, {
      reads: { engine_process_stats: { paths: [""] } },
      connectors: { "Acme CRM": { reads: { crm_accounts: { paths: [""] } } }, Shop: {} },
    })
    await expect(callTool("engine_process_stats", {}, { connector: "Acme CRM" })).rejects.toThrow(
      "engine_process_stats on Acme CRM has no read in the recorder's reads",
    )
    await expect(callTool("crm_accounts", {}, { connector: "Shop" })).rejects.toThrow(
      "crm_accounts on Shop has no read",
    )
    await expect(callTool("crm_accounts", {})).rejects.toThrow(/^crm_accounts has no read/)
    expect(live).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it("writes what playRecording replays, one tool on two connections two answers", async () => {
    const recorder = recordToolCalls(live, {
      reads: { crm_accounts: { paths: ["at"] } },
      connectors: { Shop: { reads: { crm_accounts: { paths: ["at", "tool"] } } } },
    })
    const reader = createPageReader(recorder.callTool, { connector: "Acme CRM" })
    await reader.call("crm_accounts", {})
    await reader.call("crm_accounts", {}, { connector: "Shop" })
    const replay = playRecording(
      { asOf: "2026-11-25T09:00:00.000Z", timeZone: "UTC", calls: recorder.calls },
      { connector: "Acme CRM", connectors: { Shop: { tools: ["crm_accounts"] } } },
    )
    const again = createPageReader(replay.callTool, { connector: "Acme CRM" })
    expect(await again.call("crm_accounts", {})).toEqual({ at: "own" })
    expect(await again.call("crm_accounts", {}, { connector: "Acme CRM" })).toEqual({ at: "own" })
    expect(await again.call("crm_accounts", {}, { connector: "Shop" })).toEqual({
      at: "Shop",
      tool: "crm_accounts",
    })
  })
})
