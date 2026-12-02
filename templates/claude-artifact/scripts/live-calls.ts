// The dev server's half of the live page (`MCP_URL=… pnpm dev`, vite.config.ts): it answers the
// page's calls at LIVE_CALL_PATH through the recorder's client (scripts/pulse-client.ts) of the
// server of the connector a call names, connected at its first call: the page's own at MCP_URL for
// a tool of PAGE_TOOLS alone, another of CONNECTORS (src/page.config.ts) at MCP_URL_<ID> for a tool
// of its entry alone, the tools the published page declares, so the live page reads what the
// published one may. The browser sends `{ name, arguments, connector }` from the page's own origin
// and gets the tool's result back; the credentials (MCP_TOKEN, each MCP_HEADER_<NAME>, and another
// connector's by its id) go only from here to their server, never to the browser, whose answers
// hold no credential's value even where a server sent one back and are otherwise as they came
// (scripts/credential-mask.ts). A refusal answers with a page error code (`not_allowed` for a tool
// or a connector the page does not declare, `unavailable` where the server cannot be reached, has
// no address or does not serve the connector's tools), which the page words as the published page
// would.
import type { IncomingMessage, ServerResponse } from "node:http"
import { LIVE_CALL_PATH, type LiveAnswer } from "../fixtures/live-caller.ts"
import { ownConnectorOf, PAGE_CONNECTORS, type PageConnector } from "./connectors.ts"
import { credentialsOf, variablesOf } from "./credentials.ts"
import { connectPulse, type PulseClient } from "./pulse-client.ts"

export { LIVE_CALL_PATH }

/** The largest call a page sends, in bytes: a tool's name and its arguments. */
const MAX_CALL_BYTES = 64 * 1024

class Refused extends Error {
  readonly status: number
  readonly code: Extract<LiveAnswer, { code: unknown }>["code"]

  constructor(status: number, code: Refused["code"], detail: string) {
    super(detail)
    this.status = status
    this.code = code
  }
}

/** Answers the browser with `body`, which holds no credential's value. */
function answer(response: ServerResponse, status: number, body: LiveAnswer): void {
  response.statusCode = status
  response.setHeader("content-type", "application/json; charset=utf-8")
  response.setHeader("cache-control", "no-store")
  response.end(JSON.stringify(body))
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_CALL_BYTES) throw new Refused(413, "tool_error", "The call is too large.")
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString("utf8")
}

/** The parsed body of a call: its tool, its arguments and the connector it names, unchecked. */
async function sentOf(request: IncomingMessage) {
  if (request.method !== "POST") {
    throw new Refused(405, "tool_error", `${String(request.method)} is no call: the page POSTs.`)
  }
  if (!/^application\/json\b/i.test(request.headers["content-type"] ?? "")) {
    throw new Refused(415, "tool_error", "A call is JSON (content-type application/json).")
  }
  // The page calls from its own origin; a page of another origin reads nothing through it.
  const origin = request.headers.origin
  if (
    origin !== undefined &&
    !(URL.canParse(origin) && new URL(origin).host === request.headers.host)
  ) {
    throw new Refused(403, "not_allowed", `A page of ${origin} calls nothing here.`)
  }
  const parsed = JSON.parse(await bodyOf(request)) as {
    name?: unknown
    arguments?: unknown
    connector?: unknown
  }
  const args = parsed.arguments ?? {}
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    throw new Refused(400, "tool_error", "A call's arguments are an object.")
  }
  return { ...parsed, args: args as Record<string, unknown> }
}

/**
 * The call `request` asks for and the connector of `connectors` it goes to (none named: the page's
 * own), else why the dev server makes none: a connector or a tool the page does not declare.
 */
async function callOf(request: IncomingMessage, connectors: readonly PageConnector[]) {
  const { name, args, connector: named } = await sentOf(request)
  const own = ownConnectorOf(connectors)
  const connector = named === undefined ? own : connectors.find((each) => each.name === named)
  if (connector === undefined) {
    throw new Refused(
      403,
      "not_allowed",
      `The page declares no connector ${String(named)} (CONNECTORS of src/page.config.ts), so the dev server calls none.`,
    )
  }
  if (typeof name !== "string" || !connector.tools.includes(name)) {
    const list = connector === own ? "PAGE_TOOLS" : `the tools of ${connector.name} in CONNECTORS`
    throw new Refused(
      403,
      "not_allowed",
      `The page does not declare ${String(name)} (${list} of src/page.config.ts), so the dev server does not call it.`,
    )
  }
  return { name, args, connector }
}

/**
 * What the terminal says the live page reads, a line per connector of `connectors`: the address
 * its variable sets (`MCP_URL`, `MCP_URL_<ID>`) with the tools it may call, or that it has none.
 */
export function liveLines(
  env: NodeJS.ProcessEnv,
  connectors: readonly PageConnector[] = PAGE_CONNECTORS,
): string[] {
  const own = ownConnectorOf(connectors)
  return connectors.map((connector) => {
    const { url } = variablesOf(connector.id)
    const address = env[url] ?? ""
    const tools = connector === own ? "PAGE_TOOLS only" : `its tools in CONNECTORS only`
    if (!URL.canParse(address)) {
      return `the page reads ${connector.name} at no address: set ${url}, or its sections fail`
    }
    const at = new URL(address)
    const whose = connector === own ? "" : `${connector.name} at `
    return `the page reads ${whose}${at.origin}${at.pathname} (${tools})`
  })
}

/**
 * The live page's middleware over the servers `env` names (`MCP_URL`, `MCP_TOKEN`, each
 * `MCP_HEADER_<NAME>`, and each other connector's by its id), one per connector of `connectors`
 * (default CONNECTORS'), and its close, which ends every connection. `onFailure` hears each call a
 * server could not answer, for the terminal; no credential's value is ever in it.
 */
export function liveCalls(
  env: NodeJS.ProcessEnv,
  onFailure: (line: string) => void = () => {},
  connectors: readonly PageConnector[] = PAGE_CONNECTORS,
) {
  const { mask, maskAnswer } = credentialsOf(env)
  const ids = connectors.map(({ id }) => id)
  const connecting = new Map<string, Promise<PulseClient>>()
  const client = (connector: PageConnector) => {
    const open =
      connecting.get(connector.id) ??
      connectPulse(env, "pulse-claude-artifact-dev", connector, ids).catch((error: unknown) => {
        connecting.delete(connector.id)
        throw error
      })
    connecting.set(connector.id, open)
    return open
  }
  /** Ends the connection to `connector`'s server, so its next call connects anew. */
  const drop = (connector: PageConnector) => {
    const stale = connecting.get(connector.id)
    connecting.delete(connector.id)
    void stale?.then((open) => open.close()).catch(() => undefined)
  }
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const { name, args, connector } = await callOf(request, connectors)
      let result
      try {
        result = await (await client(connector)).callTool(name, args)
      } catch (error) {
        // The next call connects anew, the server restarted say; this connection ends.
        drop(connector)
        const text = error instanceof Error ? error.message : String(error)
        const whose = connector.id === ownConnectorOf(connectors).id ? "" : `${connector.name}: `
        throw new Refused(502, "unavailable", `${whose}${text}`)
      }
      answer(response, 200, { result: maskAnswer(result) })
    } catch (error) {
      const refused =
        error instanceof Refused
          ? error
          : new Refused(400, "tool_error", error instanceof Error ? error.message : String(error))
      const detail = mask(refused.message)
      if (refused.status === 502) onFailure(detail)
      answer(response, refused.status, { code: refused.code, detail })
    }
  }
  const close = async () => {
    const open = await Promise.all(
      [...connecting.values()].map((each) => each.catch(() => undefined)),
    )
    connecting.clear()
    await Promise.all(open.map((each) => each?.close()))
  }
  return { handle, close }
}
