import {
  Client,
  InMemoryTransport,
  isJSONRPCRequest,
  type CallToolResult,
  type JSONRPCMessage,
  type JSONRPCRequest,
  type Tool,
} from "@modelcontextprotocol/client"

/**
 * An MCP server that is not Pulse's (kit-view.spec.ts): no `createComposedServer`, no
 * widget-shell, not even the SDK's server. It answers the four methods a host asks of a view's
 * server by hand, as a server in another language does: `initialize`, `tools/list`,
 * `resources/read` and `tools/call`. What it serves (a document, a tool's `_meta`, a result) is
 * exactly what it was handed, so nothing of Pulse's boot reaches the view.
 */

export interface PlainTool extends Tool {
  answer: (args: Record<string, unknown>) => CallToolResult
}

export interface PlainResource {
  uri: string
  mimeType: string
  text: string
  _meta?: Record<string, unknown>
}

export interface PlainServer {
  tools: readonly PlainTool[]
  resources: readonly PlainResource[]
}

type Answer = { result: Record<string, unknown> } | { error: { code: number; message: string } }

const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602

/** A tool as `tools/list` lists it: everything but its answer. */
function listed(tool: PlainTool): Tool {
  const entry: Partial<PlainTool> = { ...tool }
  delete entry.answer
  return entry as Tool
}

function answerOf(server: PlainServer, { method, params = {} }: JSONRPCRequest): Answer {
  switch (method) {
    case "initialize":
      return {
        result: {
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: "acme-desk", version: "1.0.0" },
        },
      }
    case "ping":
      return { result: {} }
    case "tools/list":
      return { result: { tools: server.tools.map(listed) } }
    case "resources/read": {
      const resource = server.resources.find((each) => each.uri === params.uri)
      return resource
        ? { result: { contents: [resource] } }
        : { error: { code: INVALID_PARAMS, message: `no resource ${String(params.uri)}` } }
    }
    case "tools/call": {
      const tool = server.tools.find((each) => each.name === params.name)
      const args = (params.arguments ?? {}) as Record<string, unknown>
      return tool
        ? { result: { ...tool.answer(args) } }
        : { error: { code: INVALID_PARAMS, message: `no tool ${String(params.name)}` } }
    }
    default:
      return { error: { code: METHOD_NOT_FOUND, message: `no method ${method}` } }
  }
}

/** A real MCP client connected to `server` in memory, as a host's backend holds one. */
export async function connectPlainServer(server: PlainServer): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  serverSide.onmessage = (message: JSONRPCMessage) => {
    if (!isJSONRPCRequest(message)) return
    void serverSide.send({ jsonrpc: "2.0", id: message.id, ...answerOf(server, message) })
  }
  await serverSide.start()
  const client = new Client({ name: "host-sim", version: "1.0.0" })
  await client.connect(clientSide)
  return client
}
