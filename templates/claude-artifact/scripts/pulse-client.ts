// The page's client of a Pulse MCP server in Node: the one `pnpm record` records through and
// `pnpm dev` with MCP_URL answers the page's calls through (scripts/live-calls.ts). It connects
// to MCP_URL (default http://localhost:8400/mcp, which `pnpm play` serves in the Pulse repo) with
// its credentials, when set: MCP_TOKEN as its bearer token and each MCP_HEADER_<NAME> as a header
// of its own, sent over https or to a loopback host only (scripts/credentials.ts). It refuses a
// server that does not serve every tool of PAGE_TOOLS as a page reads them, listed and marked
// read-only, and every error it passes on holds no credential's value, even where the server sent
// one back.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import {
  pageToolRefusals,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"
import { PAGE_TOOLS } from "../src/page.config.ts"
import { clearTextCredentialRefusal, credentialsOf } from "./credentials.ts"

/** The Pulse MCP server `pnpm play` serves in the Pulse repo. */
export const DEFAULT_MCP_URL = "http://localhost:8400/mcp"

/** A connected server: its address and the caller of its tools, each answer as it came. */
export interface PulseClient {
  readonly url: URL
  readonly callTool: ToolCaller
  readonly close: () => Promise<void>
}

/** Why a server cannot serve the page, one line each; a credential's value is never among them. */
export class PulseRefusal extends Error {
  readonly lines: readonly string[]

  constructor(lines: readonly string[]) {
    super(lines.join("\n"))
    this.name = "PulseRefusal"
    this.lines = lines
  }
}

/** `error` again, its message masked: a server may send a credential back in its error page. */
function maskedError(error: unknown, mask: (text: string) => string): Error {
  const masked = new Error(mask(error instanceof Error ? error.message : String(error)))
  if (error instanceof Error) masked.name = error.name
  return masked
}

/**
 * Connects to the server `env` names (`MCP_URL`, `MCP_TOKEN`, each `MCP_HEADER_<NAME>`) as `name`
 * and checks that it serves the page's tools. Rejects with a {@link PulseRefusal} where a
 * credential cannot go out or would cross the network unencrypted, or the server does not serve a
 * tool as a page reads it, else with the transport's error, masked as every error of a call is.
 */
export async function connectPulse(
  env: NodeJS.ProcessEnv,
  name = "pulse-claude-artifact",
): Promise<PulseClient> {
  const url = new URL(env.MCP_URL || DEFAULT_MCP_URL)
  const credentials = credentialsOf(env)
  const refusal = clearTextCredentialRefusal(url, credentials.variables)
  if (credentials.refusals.length > 0 || refusal !== null) {
    throw new PulseRefusal([...credentials.refusals, ...(refusal === null ? [] : [refusal])])
  }
  const { headers, mask } = credentials
  const client = new Client({ name, version: "0.1.0" })
  let listed
  try {
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: Object.keys(headers).length > 0 ? { headers } : undefined,
      }),
    )
    listed = (await client.listTools()).tools
  } catch (error) {
    await client.close().catch(() => undefined)
    throw maskedError(error, mask)
  }
  // A page writes nothing: every tool it calls is one the server lists as read-only.
  const refusals = pageToolRefusals(PAGE_TOOLS, listed)
  if (refusals.length > 0) {
    await client.close()
    throw new PulseRefusal([
      `${url.href} does not serve this page's tools as a page reads them:`,
      ...refusals,
    ])
  }
  const callTool: ToolCaller = async (tool, args) => {
    try {
      return (await client.callTool({ name: tool, arguments: args })) as ToolResult
    } catch (error) {
      throw maskedError(error, mask)
    }
  }
  return { url, callTool, close: () => client.close() }
}
