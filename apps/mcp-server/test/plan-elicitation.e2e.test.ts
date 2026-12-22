import http from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { bootServer, type BootedServer } from "./boot-server.js"

/**
 * A write that plans confirmed within its call (W7 (c) of #842) over the real boot (`createApp`)
 * and the official client: a client that declares form elicitation on the 2026-07-28 protocol is
 * asked to run the plan inside one `callTool`, the SDK carrying the plan's token between the rounds
 * as the request state, while the server, which builds a server per request, holds nothing; the
 * engine takes the cancel, or a message to every match, only on the person's yes. A client without
 * elicitation gets the plan and its token, as every other test's.
 */

/** An engine that records each request and answers a cancel with 204. */
async function startEngine() {
  const requests: string[] = []
  const server = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`)
    req.resume()
    req.on("end", () => res.writeHead(204).end())
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/engine-rest`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}

let engine: Awaited<ReturnType<typeof startEngine>>
let server: BootedServer
const clients: Client[] = []

beforeEach(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  engine = await startEngine()
  server = await bootServer({
    env: { MCP_ACTIVE_MODULES: "engine:admin", ENGINE_BASE_URL: engine.url },
  })
})

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()))
  await server.close()
  await engine.close()
  vi.restoreAllMocks()
})

/** A 2026-07-28 client whose person answers `run` to every plan, and the messages it showed. */
async function elicitingClient(run: boolean) {
  const shown: string[] = []
  const client = new Client(
    { name: "eliciting", version: "1.0.0" },
    {
      capabilities: { elicitation: { form: {} } },
      versionNegotiation: { mode: { pin: "2026-07-28" } },
    },
  )
  client.setRequestHandler("elicitation/create", (request) => {
    shown.push(request.params.message)
    return { action: "accept", content: { run } }
  })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.port}/mcp`)),
  )
  clients.push(client)
  return { client, shown }
}

const CANCEL = { name: "engine_delete_process_instance", arguments: { processInstanceId: "pi-1" } }
const textOf = (result: unknown) =>
  (result as { content: { text: string }[] }).content.map(({ text }) => text).join("")

describe("a destructive write its client asks the person to run", () => {
  it("asks within one call, showing the plan, and cancels once on the person's yes", async () => {
    const { client, shown } = await elicitingClient(true)
    const result = await client.callTool(CANCEL)
    expect(JSON.parse(textOf(result))).toEqual({ success: true, processInstanceId: "pi-1" })
    expect(shown).toEqual([
      "engine_delete_process_instance on default sends DELETE /process-instance/pi-1 for " +
        'processInstanceId "pi-1". Nothing was sent yet.',
    ])
    expect(engine.requests).toEqual(["DELETE /engine-rest/process-instance/pi-1"])
  })

  it("sends nothing on the person's no", async () => {
    const { client } = await elicitingClient(false)
    const result = await client.callTool(CANCEL)
    expect(JSON.parse(textOf(result))).toEqual({
      status: "declined",
      plan: {
        tool: "engine_delete_process_instance",
        engine: "default",
        targets: { processInstanceId: "pi-1" },
        requests: [{ method: "DELETE", path: "/process-instance/pi-1" }],
      },
    })
    expect(engine.requests).toEqual([])
  })

  it("asks before a message to every match, and correlates one with a single match unasked", async () => {
    const { client, shown } = await elicitingClient(true)
    const correlate = (more: object) =>
      client.callTool({
        name: "engine_correlate_message",
        arguments: { messageName: "Paid", ...more },
      })
    await correlate({ processInstanceId: "pi-1" })
    expect(shown).toEqual([])
    expect(engine.requests).toEqual(["POST /engine-rest/message"])
    await correlate({ all: true })
    expect(shown).toEqual([
      "engine_correlate_message on default sends POST /message for " +
        'messageName "Paid", all true. It reaches every match on the engine: no ' +
        "processInstanceId, businessKey or correlationKeys narrows it. Nothing was sent yet.",
    ])
    expect(engine.requests).toEqual(["POST /engine-rest/message", "POST /engine-rest/message"])
  })

  it("answers the plan and its token to a client without elicitation, sending nothing", async () => {
    const result = await server.client.callTool(CANCEL)
    expect(JSON.parse(textOf(result))).toMatchObject({
      status: "planned",
      plan: { requests: [{ method: "DELETE", path: "/process-instance/pi-1" }] },
    })
    expect(engine.requests).toEqual([])
  })
})
