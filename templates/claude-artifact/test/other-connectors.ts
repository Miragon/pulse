import { ownConnectorOf, PAGE_CONNECTORS } from "../scripts/connectors.ts"
import { variablesOf } from "../scripts/credentials.ts"
import { type FakeCall, type FakeMcpServerOptions, startFakeMcpServer } from "./fake-mcp-server.ts"

/**
 * A stand-in for each connector of CONNECTORS beside the page's own (src/page.config.ts; none in
 * the template), on loopback, each listing that connector's tools read-only, for a test that runs
 * `pnpm record` in a copy of the page against a stand-in of the page's own: the recorder reaches
 * every connector the page reads before any call, so a copy that adds one runs the same test.
 */
export interface OtherConnectors {
  /** Each one's address by its variable, MCP_URL_<ID>. */
  readonly env: Readonly<Record<string, string>>
  /** Every call they got, in no order across them. */
  readonly calls: () => readonly FakeCall[]
  readonly close: () => Promise<void>
}

/** Starts the stand-ins, each answering a call with `answer` (default an empty answer). */
export async function startOtherConnectors(
  answer: FakeMcpServerOptions["answer"] = () => ({}),
): Promise<OtherConnectors> {
  const own = ownConnectorOf(PAGE_CONNECTORS)
  const others = PAGE_CONNECTORS.filter((connector) => connector !== own)
  const servers = await Promise.all(
    others.map(async ({ id, tools }) => {
      const server = await startFakeMcpServer({ tools, answer })
      return { variable: variablesOf(id).url, server }
    }),
  )
  return {
    env: Object.fromEntries(servers.map(({ variable, server }) => [variable, server.url])),
    calls: () => servers.flatMap(({ server }) => server.calls),
    close: async () => {
      await Promise.all(servers.map(({ server }) => server.close()))
    },
  }
}
