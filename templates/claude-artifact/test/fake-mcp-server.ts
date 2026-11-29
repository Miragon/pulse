import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"

/**
 * A Pulse MCP server as the live page's dev server meets it, on loopback: Streamable HTTP with
 * JSON answers, stateless (no session), the 2025 `initialize` handshake. It lists `tools`, each
 * read-only unless named in `writes`, and answers a call of a listed tool with `answer`. It keeps
 * every call it got and the bearer token it came with, so a test sees what reached the server.
 */
export interface FakeMcpServer {
  readonly url: string
  readonly calls: readonly { name: string; arguments: unknown; authorization?: string }[]
  readonly close: () => Promise<void>
}

interface JsonRpcRequest {
  readonly id?: number | string
  readonly method: string
  readonly params?: { name?: string; arguments?: unknown; protocolVersion?: string }
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of request as AsyncIterable<Buffer>) chunks.push(chunk)
  return Buffer.concat(chunks).toString("utf8")
}

export async function startFakeMcpServer(options: {
  readonly tools: readonly string[]
  readonly writes?: readonly string[]
  readonly answer: (name: string, args: unknown) => unknown
}): Promise<FakeMcpServer> {
  const calls: { name: string; arguments: unknown; authorization?: string }[] = []
  const result = (message: JsonRpcRequest, authorization: string | undefined) => {
    const { method, params = {} } = message
    if (method === "initialize") {
      return {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "fake-pulse", version: "0.0.0" },
      }
    }
    if (method === "tools/list") {
      const tools = options.tools.map((name) => ({
        name,
        inputSchema: { type: "object" },
        annotations: { readOnlyHint: !options.writes?.includes(name) },
      }))
      return { tools }
    }
    if (method === "tools/call" && options.tools.includes(String(params.name))) {
      calls.push({ name: String(params.name), arguments: params.arguments, authorization })
      const answer = options.answer(String(params.name), params.arguments)
      return {
        content: [{ type: "text", text: JSON.stringify(answer) }],
        structuredContent: answer,
      }
    }
    return undefined
  }
  const server = createServer((request, response) => {
    if (request.method !== "POST") {
      response.writeHead(405).end()
      return
    }
    void bodyOf(request).then((text) => {
      const message = JSON.parse(text) as JsonRpcRequest
      if (message.id === undefined) {
        response.writeHead(202).end()
        return
      }
      const answered = result(message, request.headers.authorization)
      const reply =
        answered === undefined
          ? { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } }
          : { jsonrpc: "2.0", id: message.id, result: answered }
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(reply))
    })
  })
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}/mcp`,
    calls,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}
