// The page's connectors as `pnpm record` reaches them (CONNECTORS of src/page.config.ts): the
// page's own at MCP_URL and each other at MCP_URL_<ID>, each through the recorder's client
// (scripts/pulse-client.ts) with its own credentials, each checked to mark every tool the page
// calls on it read-only before any call goes out. A call goes to the server of the connector it
// names, the page's own where it names none, and the recording keeps what the page reads of each
// connector's calls by that connector's tools (`recordedReadsOf`): the variant's recorded reads
// for the page's own, src/data/other-recorded-reads.ts for another; and of each server what it
// listed of the page's tools there (`toolLists`).
import type {
  ConnectorCalls,
  RecordedRead,
  RecordedToolList,
  ToolCaller,
} from "@miragon/pulse-widget-shell/widgets"
import type { VariantReads } from "../src/data/page-reads.ts"
import { CONNECTORS } from "../src/page.config.ts"
import { connectorIdRefusal, OWN_CONNECTOR } from "./credentials.ts"
import { connectPulse, PulseRefusal, type PageConnector, type PulseClient } from "./pulse-client.ts"

export type { PageConnector }

/** Every connector of CONNECTORS, the page's own first. */
export const PAGE_CONNECTORS: readonly PageConnector[] = Object.entries(CONNECTORS)
  .map(([id, { name, tools }]) => ({ id, name, tools }))
  .sort((a, b) => Number(b.id === OWN_CONNECTOR) - Number(a.id === OWN_CONNECTOR))

/** The page's own connector of `connectors`, which every list of the page's connectors holds. */
export function ownConnectorOf(connectors: readonly PageConnector[]): PageConnector {
  const own = connectors.find((connector) => connector.id === OWN_CONNECTOR)
  if (own === undefined) {
    throw new PulseRefusal([
      `CONNECTORS of src/page.config.ts names no ${OWN_CONNECTOR}, the page's own connector: ` +
        `keep ${OWN_CONNECTOR}: { name: CONNECTOR_NAME, server: …, tools: PAGE_TOOLS }.`,
    ])
  }
  return own
}

/**
 * Why `connectors` cannot be reached at all, one line each: an id no variable takes, one name
 * twice.
 */
export function connectorRefusals(connectors: readonly PageConnector[]): string[] {
  const refusals = connectors.flatMap(({ id }) => connectorIdRefusal(id) ?? [])
  const seen = new Set<string>()
  for (const { name } of connectors) {
    if (seen.has(name)) {
      refusals.push(
        `CONNECTORS of src/page.config.ts names the connector ${name} twice: a page calls each ` +
          "connector by its one name, so give each its own.",
      )
    }
    seen.add(name)
  }
  return refusals
}

/** Each tool of `tools` that `recorded` holds a read of, with its read. */
const readsOf = (recorded: Readonly<Record<string, RecordedRead>>, tools: readonly string[]) =>
  Object.fromEntries(
    tools.flatMap((tool) => (Object.hasOwn(recorded, tool) ? [[tool, recorded[tool]]] : [])),
  )

/**
 * What `recordToolCalls` keeps of each connector's calls, from the reads of a variant
 * (`variantReads`): the page's own as `reads` of the tools it calls there, from the variant's
 * recorded reads (`recorded`), each other by its name in `connectors` with the reads of its own
 * tools, from those of the connectors beside the page's own (`others`), so a tool called on the
 * wrong connector is refused unmade and a tool the page's own connector serves too keeps what the
 * page reads of it on each (two connectors beside the page's own that serve one tool share the
 * read `others` holds for it).
 */
export function recordedReadsOf(
  { recorded, others }: Pick<VariantReads, "recorded" | "others">,
  connectors: readonly PageConnector[] = PAGE_CONNECTORS,
): { reads: Record<string, RecordedRead>; connectors: Record<string, ConnectorCalls> } {
  const own = ownConnectorOf(connectors)
  const beside = connectors.filter((connector) => connector !== own)
  return {
    reads: readsOf(recorded, own.tools),
    connectors: Object.fromEntries(
      beside.map(({ name, tools }) => [name, { reads: readsOf(others, tools) }]),
    ),
  }
}

/**
 * The connected servers of the page's connectors: a caller over all of them, what each listed of
 * the page's tools on it, and their close.
 */
export interface ConnectedServers {
  /** Sends a call to the server of the connector it names, the page's own where it names none. */
  readonly callTool: ToolCaller
  /** Each server's list of the page's tools on it, the page's own first, as a recording keeps it. */
  readonly toolLists: readonly RecordedToolList[]
  readonly close: () => Promise<void>
}

/**
 * The lines of `failure`, the connection to `connector` failing: a refusal's own lines, which name
 * the variables and the server; another failure's text, after the connector's name where it is not
 * the page's own.
 */
function failureLines(
  failure: unknown,
  connector: PageConnector | undefined,
  own: PageConnector,
): readonly string[] {
  if (failure instanceof PulseRefusal) return failure.lines
  const text = failure instanceof Error ? failure.message : String(failure)
  return [connector === undefined || connector === own ? text : `${connector.name}: ${text}`]
}

/** Closes every client of `clients`, whatever each answers. */
async function closeAll(clients: readonly PulseClient[]): Promise<void> {
  await Promise.all(clients.map((client) => client.close().catch(() => undefined)))
}

/**
 * Connects to the server of each of `connectors` (default CONNECTORS') that `env` names, as `name`,
 * and checks each serves the tools the page calls on it read-only. Rejects with one
 * {@link PulseRefusal} of every connector's refusals, closing what it connected, before any call.
 */
export async function connectServers(
  env: NodeJS.ProcessEnv,
  name: string,
  connectors: readonly PageConnector[] = PAGE_CONNECTORS,
): Promise<ConnectedServers> {
  const own = ownConnectorOf(connectors)
  const refused = connectorRefusals(connectors)
  if (refused.length > 0) throw new PulseRefusal(refused)
  const ids = connectors.map(({ id }) => id)
  const outcomes = await Promise.allSettled(
    connectors.map((connector) => connectPulse(env, name, connector, ids)),
  )
  const clients = outcomes.flatMap((outcome) =>
    outcome.status === "fulfilled" ? [outcome.value] : [],
  )
  const lines = outcomes.flatMap((outcome, index) =>
    outcome.status === "rejected" ? failureLines(outcome.reason, connectors[index], own) : [],
  )
  if (lines.length > 0) {
    await closeAll(clients)
    throw new PulseRefusal(lines)
  }
  const byName = new Map(connectors.map((connector, index) => [connector.name, clients[index]]))
  const callTool: ToolCaller = async (tool, args, options) => {
    const client = byName.get(options?.connector ?? own.name)
    if (client === undefined) {
      throw new Error(
        `${tool} reads ${String(options?.connector)}, which CONNECTORS of src/page.config.ts does not name.`,
      )
    }
    return client.callTool(tool, args)
  }
  const toolLists = clients.map((client) => client.toolList)
  return { callTool, toolLists, close: () => closeAll(clients) }
}
