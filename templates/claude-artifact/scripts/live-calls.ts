// The dev server's half of the live page (`MCP_URL=… pnpm dev`, vite.config.ts): it answers the
// page's calls at LIVE_CALL_PATH through the recorder's client of the Pulse MCP server at MCP_URL
// (scripts/pulse-client.ts), connected at the first call, for a tool of PAGE_TOOLS alone, the
// tools the published page declares, so the live page reads what the published one may. The
// browser sends `{ name, arguments }` from the page's own origin and gets the tool's result back;
// the credentials (MCP_TOKEN, each MCP_HEADER_<NAME>) go only from here to the server, never to the
// browser, whose answers hold no credential's value even where the server sent one back and are
// otherwise as they came (scripts/credential-mask.ts). A refusal answers with a page error code
// (`not_allowed` for a tool PAGE_TOOLS leaves out, `unavailable` where the server cannot be reached
// or does not serve the page's tools), which the page words as the published page would.
import type { IncomingMessage, ServerResponse } from "node:http"
import { LIVE_CALL_PATH, type LiveAnswer } from "../fixtures/live-caller.ts"
import { PAGE_TOOLS } from "../src/page.config.ts"
import { credentialsOf } from "./credentials.ts"
import { connectPulse, type PulseClient } from "./pulse-client.ts"

export { LIVE_CALL_PATH }

/** The largest call a page sends, in bytes: a tool's name and its arguments. */
const MAX_CALL_BYTES = 64 * 1024

const PAGE_TOOL_NAMES: ReadonlySet<string> = new Set(PAGE_TOOLS)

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

/** The call `request` asks for, else why the dev server makes none. */
async function callOf(request: IncomingMessage) {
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
  const parsed = JSON.parse(await bodyOf(request)) as { name?: unknown; arguments?: unknown }
  const args = parsed.arguments ?? {}
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    throw new Refused(400, "tool_error", "A call's arguments are an object.")
  }
  if (typeof parsed.name !== "string" || !PAGE_TOOL_NAMES.has(parsed.name)) {
    throw new Refused(
      403,
      "not_allowed",
      `The page does not declare ${String(parsed.name)} (PAGE_TOOLS of src/page.config.ts), so the dev server does not call it.`,
    )
  }
  return { name: parsed.name, args: args as Record<string, unknown> }
}

/**
 * The live page's middleware over the server `env` names (`MCP_URL`, `MCP_TOKEN`, each
 * `MCP_HEADER_<NAME>`) and its close, which ends the connection. `onFailure` hears each call the
 * server could not answer, for the terminal; no credential's value is ever in it.
 */
export function liveCalls(env: NodeJS.ProcessEnv, onFailure: (line: string) => void = () => {}) {
  const { mask, maskAnswer } = credentialsOf(env)
  let connecting: Promise<PulseClient> | undefined
  const client = () =>
    (connecting ??= connectPulse(env, "pulse-claude-artifact-dev").catch((error: unknown) => {
      connecting = undefined
      throw error
    }))
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const { name, args } = await callOf(request)
      let result
      try {
        result = await (await client()).callTool(name, args)
      } catch (error) {
        // The next call connects anew, the server restarted say; this connection ends.
        const stale = connecting
        connecting = undefined
        void stale?.then((open) => open.close()).catch(() => undefined)
        throw new Refused(
          502,
          "unavailable",
          error instanceof Error ? error.message : String(error),
        )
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
    const open = await connecting?.catch(() => undefined)
    connecting = undefined
    await open?.close()
  }
  return { handle, close }
}
