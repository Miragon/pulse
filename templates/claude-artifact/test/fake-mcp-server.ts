import { createServer, type IncomingHttpHeaders, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import type { ListedTool } from "@miragon/pulse-widget-shell/widgets"

/**
 * A Pulse MCP server as the recorder and the live page's dev server meet it, on loopback, or any
 * other MCP server: Streamable HTTP with JSON answers, stateless (no session), the 2025
 * `initialize` handshake. It lists `tools`, each read-only unless named in `writes` (or each as
 * `listing` lists it), and answers a call of a listed tool with `answer`, as `answerAs` says. It
 * keeps every call it got with the headers it came with, so a test sees what reached the server.
 */
export interface FakeMcpServer {
  readonly url: string
  readonly calls: readonly FakeCall[]
  readonly close: () => Promise<void>
}

/** A call that reached the server: the tool, its arguments and the request's headers. */
export interface FakeCall {
  readonly name: string
  readonly arguments: unknown
  /** The request's authorization header, a bearer token's, as it came. */
  readonly authorization?: string
  /** Every header of the request, by its lower-case name. */
  readonly headers: Readonly<Record<string, string>>
}

export interface FakeMcpServerOptions {
  readonly tools: readonly string[]
  readonly writes?: readonly string[]
  /**
   * The tools as `tools/list` gives them, each with its schemas and annotations, in place of the
   * entries `tools` and `writes` make (an object's input schema, read-only unless a write): a
   * stand-in that lists its tools as the server it stands in for does.
   */
  readonly listing?: readonly ListedTool[]
  /** The answer to a call of a listed tool; it sees the request's headers, to send one back. */
  readonly answer: (
    name: string,
    args: unknown,
    headers: Readonly<Record<string, string>>,
  ) => unknown
  /**
   * How an answer goes out: `"both"`, the default, as its structured content with its JSON as the
   * first text block, as the Pulse MCP server answers; `"text"` as that text block alone, as a
   * server whose tool declares no output schema answers. An answer that is no object, a top-level
   * array say, always goes as its text alone, since structured content is an object.
   */
  readonly answerAs?: "both" | "text"
  /**
   * Answers every request with this HTTP status and the request's headers as its body, as a
   * careless server's error page shows them.
   */
  readonly refuseWith?: number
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

/** A request's headers, each by its lower-case name, a repeated one joined. */
const headersOf = (headers: IncomingHttpHeaders): Record<string, string> =>
  Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(", ") : String(value),
    ]),
  )

/** A tool's result for `answer`: structured where it can be and `answerAs` asks, in text always. */
function resultOf(answer: unknown, answerAs: FakeMcpServerOptions["answerAs"]) {
  const content = [{ type: "text", text: JSON.stringify(answer) }]
  const structured = typeof answer === "object" && answer !== null && !Array.isArray(answer)
  return answerAs !== "text" && structured ? { content, structuredContent: answer } : { content }
}

export async function startFakeMcpServer(options: FakeMcpServerOptions): Promise<FakeMcpServer> {
  const calls: FakeCall[] = []
  const result = (message: JsonRpcRequest, headers: Record<string, string>) => {
    const { method, params = {} } = message
    if (method === "initialize") {
      return {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "fake-pulse", version: "0.0.0" },
      }
    }
    if (method === "tools/list") {
      const tools =
        options.listing ??
        options.tools.map((name) => ({
          name,
          inputSchema: { type: "object" },
          annotations: { readOnlyHint: !options.writes?.includes(name) },
        }))
      return { tools }
    }
    if (method === "tools/call" && options.tools.includes(String(params.name))) {
      const name = String(params.name)
      calls.push({
        name,
        arguments: params.arguments,
        authorization: headers.authorization,
        headers,
      })
      return resultOf(options.answer(name, params.arguments, headers), options.answerAs)
    }
    return undefined
  }
  const server = createServer((request, response) => {
    if (request.method !== "POST") {
      response.writeHead(405).end()
      return
    }
    const headers = headersOf(request.headers)
    if (options.refuseWith !== undefined) {
      response.writeHead(options.refuseWith).end(JSON.stringify(headers))
      return
    }
    void bodyOf(request).then((text) => {
      const message = JSON.parse(text) as JsonRpcRequest
      if (message.id === undefined) {
        response.writeHead(202).end()
        return
      }
      const answered = result(message, headers)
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
