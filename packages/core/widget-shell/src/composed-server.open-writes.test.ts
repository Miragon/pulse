import http from "node:http"
import type { ServerContext } from "@modelcontextprotocol/server"
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { z } from "zod"
import { createComposedServer, type RunningServer } from "./composed-server.js"
import { OVER_SOCKETS, withPlugins } from "./composed-server.test-support.js"
import { createToolRegistrar } from "./tool-registrar.js"

/**
 * A write under way when the server stops: its request reached the engine, so it leaves its one
 * audit line, `may-have-applied`, whether the drain timed out on it or its client had left, and
 * none more if its handler ends after that.
 */

let log: MockInstance<(line: string) => void>
let running: RunningServer | undefined
/** Ends each write under way, in the order they came. */
let end: (() => void)[] = []

beforeEach(() => {
  end = []
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  await running?.shutdown()
  vi.restoreAllMocks()
})

const auditLines = () =>
  log.mock.calls
    .map(([line]) => String(line).replace(/ ref=\d+ /, " ref=N "))
    .filter((line) => line.startsWith("write "))

/** What a write of the server waits for: its engine's answer, or whatever else ends it. */
type Wait = (ctx?: ServerContext) => Promise<unknown>

const answered: Wait = () => new Promise((resolve) => end.push(() => resolve({ added: true })))

/** A server of one write, `notes_add_note`, that waits by `wait`; its drain gives up after 30 ms. */
async function boot(wait: Wait = answered) {
  const plugin = {
    name: "notes",
    register: (server: Parameters<typeof createToolRegistrar>[0]) =>
      createToolRegistrar(
        server,
        {},
      )({
        name: "notes_add_note",
        description: "Adds a note.",
        inputSchema: { noteId: z.string() },
        annotations: { destructiveHint: false },
        audit: { targets: ["noteId"] },
        handler: (_client, _args, ctx) => wait(ctx),
      }),
  }
  const composed = await createComposedServer({
    info: { name: "open-writes", version: "0.0.0" },
    ...withPlugins(plugin),
    bundle: { jsPath: "/nonexistent/mcp-app.js" },
    env: {},
  })
  return (running = await composed.listen({ port: 0, host: "127.0.0.1", drainTimeoutMs: 30 }))
}

const MODERN = "2026-07-28"
const ENVELOPE = {
  "io.modelcontextprotocol/protocolVersion": MODERN,
  "io.modelcontextprotocol/clientInfo": { name: "unit", version: "0" },
  "io.modelcontextprotocol/clientCapabilities": {},
}

/** The call that adds `noteId`, sent on a connection of its own; whatever ends it is ignored. */
function add({ port }: RunningServer, noteId: string, protocol = "2025-06-18") {
  const params = { name: "notes_add_note", arguments: { noteId } }
  const modern = protocol === MODERN
  const request = http.request({
    host: "127.0.0.1",
    port,
    method: "POST",
    path: "/mcp",
    agent: false,
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": protocol,
      ...(modern && { "mcp-method": "tools/call", "mcp-name": params.name }),
    },
  })
  request.on("error", () => {})
  request.on("response", (response) => response.on("error", () => {}).resume())
  const sent = modern ? { ...params, _meta: ENVELOPE } : params
  request.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: sent }))
  return request
}

const line = (outcome: string, noteId: string) =>
  `write notes_add_note ${outcome} ref=N engine=- caller=- noteId="${noteId}"`

describe("a write under way when the server stops", OVER_SOCKETS, () => {
  it("leaves its line may-have-applied once the drain gave up, and none when it ends later", async () => {
    const server = await boot()
    add(server, "n-1")
    add(server, "n-2")
    await vi.waitFor(() => expect(end).toHaveLength(2))
    await server.shutdown()
    const open = [line("may-have-applied", "n-1"), line("may-have-applied", "n-2")]
    expect(auditLines().sort()).toEqual(open)
    for (const answer of end) answer()
    await new Promise((resolve) => setImmediate(resolve))
    expect(auditLines().sort()).toEqual(open)
  })

  it("leaves its own line where it ended within the drain", async () => {
    const server = await boot()
    add(server, "n-1")
    await vi.waitFor(() => expect(end).toHaveLength(1))
    const stopped = server.shutdown()
    end[0]()
    await stopped
    expect(auditLines()).toEqual([line("done", "n-1")])
  })

  it("leaves its line where its client had left, which the drain no longer waits for", async () => {
    const server = await boot()
    const request = add(server, "n-1")
    await vi.waitFor(() => expect(end).toHaveLength(1))
    request.destroy()
    await server.shutdown()
    expect(auditLines()).toEqual([line("may-have-applied", "n-1")])
  })

  it("says may-have-applied, not failed, of a write the server's close aborts", async () => {
    const aborted: Wait = (ctx) =>
      new Promise((_resolve, reject) => {
        const stop = () => reject(new Error("aborted"))
        ctx?.mcpReq.signal.addEventListener("abort", stop)
        end.push(stop)
      })
    const server = await boot(aborted)
    add(server, "n-1", MODERN)
    await vi.waitFor(() => expect(end).toHaveLength(1))
    await server.shutdown()
    expect(auditLines()).toEqual([line("may-have-applied", "n-1")])
  })
})
