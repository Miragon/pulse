// The page's client of a Pulse MCP server in Node: the one `pnpm record` records through and
// `pnpm dev` with MCP_URL answers the page's calls through (scripts/live-calls.ts). It connects
// to MCP_URL (default http://localhost:8400/mcp, which `pnpm play` serves in the Pulse repo) with
// MCP_TOKEN, when set, as its bearer token, sent over https or to a loopback host only
// (scripts/token-target.ts), and refuses a server that does not serve every tool of PAGE_TOOLS as
// a page reads it: listed and marked read-only.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import {
  pageToolRefusals,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"
import { PAGE_TOOLS } from "../src/page.config.ts"
import { clearTextTokenRefusal } from "./token-target.ts"

/** The Pulse MCP server `pnpm play` serves in the Pulse repo. */
export const DEFAULT_MCP_URL = "http://localhost:8400/mcp"

/** A connected server: its address and the caller of its tools, each answer as it came. */
export interface PulseClient {
  readonly url: URL
  readonly callTool: ToolCaller
  readonly close: () => Promise<void>
}

/** Why a server cannot serve the page, one line each; the token is never among them. */
export class PulseRefusal extends Error {
  readonly lines: readonly string[]

  constructor(lines: readonly string[]) {
    super(lines.join("\n"))
    this.name = "PulseRefusal"
    this.lines = lines
  }
}

/**
 * Connects to the server `env` names (`MCP_URL`, `MCP_TOKEN`) as `name` and checks that it
 * serves the page's tools. Rejects with a {@link PulseRefusal} where the token would cross the
 * network unencrypted or the server does not serve a tool as a page reads it, else with the
 * transport's error.
 */
export async function connectPulse(
  env: NodeJS.ProcessEnv,
  name = "pulse-claude-artifact",
): Promise<PulseClient> {
  const url = new URL(env.MCP_URL || DEFAULT_MCP_URL)
  const token = env.MCP_TOKEN
  const refusal = clearTextTokenRefusal(url, token)
  if (refusal !== null) throw new PulseRefusal([refusal])
  const client = new Client({ name, version: "0.1.0" })
  await client.connect(
    new StreamableHTTPClientTransport(url, {
      requestInit: token ? { headers: { authorization: `Bearer ${token}` } } : undefined,
    }),
  )
  // A page writes nothing: every tool it calls is one the server lists as read-only.
  const refusals = pageToolRefusals(PAGE_TOOLS, (await client.listTools()).tools)
  if (refusals.length > 0) {
    await client.close()
    throw new PulseRefusal([
      `${url.href} does not serve this page's tools as a page reads them:`,
      ...refusals,
    ])
  }
  const callTool: ToolCaller = async (tool, args) =>
    (await client.callTool({ name: tool, arguments: args })) as ToolResult
  return { url, callTool, close: () => client.close() }
}
