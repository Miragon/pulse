// The page's client of a Pulse MCP server, or of any other the page reads, in Node: the one
// `pnpm record` records through and `pnpm dev` with MCP_URL answers the page's calls through
// (scripts/live-calls.ts), one per connector of CONNECTORS (src/page.config.ts,
// scripts/connectors.ts). For the page's own connector it connects to MCP_URL (default
// http://localhost:8400/mcp, which `pnpm play` serves in the Pulse repo) with its credentials, when
// set: MCP_TOKEN as its bearer token and each MCP_HEADER_<NAME> as a header of its own; for another
// to MCP_URL_<ID> with MCP_TOKEN_<ID> and each MCP_HEADER_<ID>__<NAME>; each sent over https or to
// a loopback host only (scripts/credentials.ts). It refuses a server that does not serve every tool
// the page calls on that connector as a page reads them, listed and marked read-only, keeps what
// the server listed of those tools for the recording (`toolList`), and every error it passes on
// holds no credential's value, even where the server sent one back.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import {
  pageToolRefusals,
  recordedToolList,
  type RecordedToolList,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"
import { CONNECTOR_NAME, CONNECTORS, PAGE_TOOLS } from "../src/page.config.ts"
import {
  clearTextCredentialRefusal,
  credentialsOf,
  OWN_CONNECTOR,
  variablesOf,
} from "./credentials.ts"

/** The Pulse MCP server `pnpm play` serves in the Pulse repo. */
export const DEFAULT_MCP_URL = "http://localhost:8400/mcp"

/** A connector the page reads: its id in CONNECTORS, its name and the tools it calls there. */
export interface PageConnector {
  readonly id: string
  readonly name: string
  readonly tools: readonly string[]
}

/** The page's own connector: CONNECTOR_NAME with the tools of PAGE_TOOLS. */
export const OWN_PAGE_CONNECTOR: PageConnector = {
  id: OWN_CONNECTOR,
  name: CONNECTOR_NAME,
  tools: PAGE_TOOLS,
}

/** Every id of CONNECTORS, whose header variables are no header of the page's own connector. */
export const CONNECTOR_IDS: readonly string[] = Object.keys(CONNECTORS)

/**
 * A connected server: its address, the caller of its tools, each answer as it came, and what it
 * listed of the tools the page calls on it, as a recording keeps that (`recordedToolList`: their
 * schemas and annotations, named by the connector's name beside the page's own).
 */
export interface PulseClient {
  readonly url: URL
  readonly callTool: ToolCaller
  readonly toolList: RecordedToolList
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
 * The address of `connector`'s server: MCP_URL for the page's own (else the one `pnpm play`
 * serves), MCP_URL_<ID> for another, which it refuses without.
 */
function addressOf(env: NodeJS.ProcessEnv, connector: PageConnector): URL {
  const { url } = variablesOf(connector.id)
  const address = env[url]
  if (connector.id === OWN_CONNECTOR) return new URL(address || DEFAULT_MCP_URL)
  if (address) return new URL(address)
  throw new PulseRefusal([
    `${url} is not set: set it to the address of the MCP server the page reads as ` +
      `${connector.name} (CONNECTORS of src/page.config.ts).`,
  ])
}

/**
 * Connects to the server of `connector` (the page's own by default) that `env` names (`MCP_URL`,
 * `MCP_TOKEN`, each `MCP_HEADER_<NAME>`; another's by its id, scripts/credentials.ts) as `name`,
 * every id of CONNECTORS in `ids`, and checks that it serves the tools the page calls on it.
 * Rejects with a {@link PulseRefusal} where a credential cannot go out or would cross the network
 * unencrypted, another connector has no address, or the server does not serve a tool as a page
 * reads it, else with the transport's error, masked as every error of a call is.
 */
export async function connectPulse(
  env: NodeJS.ProcessEnv,
  name = "pulse-claude-artifact",
  connector: PageConnector = OWN_PAGE_CONNECTOR,
  ids: readonly string[] = CONNECTOR_IDS,
): Promise<PulseClient> {
  const url = addressOf(env, connector)
  const credentials = credentialsOf(env, connector.id, ids)
  const address = variablesOf(connector.id).url
  const refusal = clearTextCredentialRefusal(url, credentials.variables, address)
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
  const refusals = pageToolRefusals(connector.tools, listed)
  if (refusals.length > 0) {
    await client.close()
    const whose = connector.id === OWN_CONNECTOR ? "this page's tools" : `${connector.name}'s tools`
    throw new PulseRefusal([
      `${url.href} does not serve ${whose} as a page reads them:`,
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
  const named = connector.id === OWN_CONNECTOR ? undefined : connector.name
  const toolList = recordedToolList(listed, connector.tools, named)
  return { url, callTool, toolList, close: () => client.close() }
}
