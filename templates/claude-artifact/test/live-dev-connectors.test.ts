import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { liveToolCaller } from "../fixtures/live-caller.ts"
import type { PageConnector } from "../scripts/connectors.ts"
import { liveCalls, liveLines } from "../scripts/live-calls.ts"
import {
  desksEnv,
  OWN_DESK,
  SECOND_DESK,
  SECOND_KEY,
  SECOND_TOKEN,
  secondAnswer,
  startDesks,
} from "./two-desks.ts"

/**
 * The live `pnpm dev` of a page over two connectors (scripts/live-calls.ts): a call goes to the
 * server of the connector it names, the page's own where it names none, for a tool of that
 * connector alone; the second's credentials reach its server alone and no answer the browser gets;
 * a connector the page does not declare, or one without its address, answers a page error. The
 * dev server's middleware runs on a plain server here, against the two desks of test/two-desks.ts;
 * test/live-dev.test.ts holds the page's own connector through Vite's dev server.
 */

/** The page's connectors: the example's desk as its own, and the second beside it. */
const CONNECTORS: readonly PageConnector[] = [
  { id: "page", name: OWN_DESK, tools: SECOND_DESK.tools },
  { id: SECOND_DESK.id, name: SECOND_DESK.name, tools: SECOND_DESK.tools },
]
const TOOL = SECOND_DESK.tools[0] ?? ""

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** The live middleware over `env` on a server of its own, and the page's caller of it. */
async function livePage(env: Record<string, string>) {
  const failures: string[] = []
  const calls = liveCalls(env, (line) => failures.push(line), CONNECTORS)
  const server: Server = createServer((request, response) => void calls.handle(request, response))
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  cleanups.push(async () => {
    await calls.close()
    await new Promise((done) => server.close(done))
  })
  const { port } = server.address() as AddressInfo
  const callTool = liveToolCaller({
    connector: OWN_DESK,
    origin: `http://127.0.0.1:${String(port)}`,
  })
  return { callTool, failures }
}

describe("pnpm dev with MCP_URL over two connectors", () => {
  it("sends each call to its connector's server, the second's credentials to it alone", async () => {
    const desks = await startDesks({
      // A careless server: it sends the API key back beside what the page reads.
      answer: (args, headers) => ({ ...secondAnswer(args), echo: headers["x-api-key"] }),
    })
    cleanups.push(desks.close)
    const { callTool } = await livePage(desksEnv(desks))
    const own = await callTool(TOOL, { queue: "first-line", days: 14 })
    const second = await callTool(TOOL, { queue: "first-line" }, { connector: SECOND_DESK.name })
    expect(own.structuredContent).toMatchObject({ open: 37 })
    expect(second.structuredContent).toMatchObject({
      open: 12,
      echo: "[MCP_HEADER_SECOND__X_API_KEY]",
    })
    expect(JSON.stringify(second)).not.toContain(SECOND_KEY)
    expect(desks.own.calls.map((call) => call.headers.authorization)).toEqual([undefined])
    expect(desks.second.calls.map((call) => call.headers)).toEqual([
      expect.objectContaining({ authorization: `Bearer ${SECOND_TOKEN}`, "x-api-key": SECOND_KEY }),
    ])
  })

  it("refuses a connector the page does not declare and a tool its connector leaves out, before any server", async () => {
    const desks = await startDesks()
    cleanups.push(desks.close)
    const { callTool } = await livePage(desksEnv(desks))
    await expect(callTool(TOOL, {}, { connector: "Acme CRM" })).rejects.toMatchObject({
      code: "not_allowed",
      connector: "Acme CRM",
    })
    await expect(
      callTool("desk_reopen_ticket", {}, { connector: SECOND_DESK.name }),
    ).rejects.toMatchObject({ code: "not_allowed", connector: SECOND_DESK.name })
    expect([desks.own.calls, desks.second.calls]).toEqual([[], []])
  })

  it("answers the second connector's calls as unavailable without its address, the page's own still read", async () => {
    const desks = await startDesks()
    cleanups.push(desks.close)
    const env = { ...desksEnv(desks), MCP_URL_SECOND: "" }
    const { callTool, failures } = await livePage(env)
    const refused = await callTool(TOOL, {}, { connector: SECOND_DESK.name }).catch(
      (error: unknown) => error,
    )
    expect(refused).toMatchObject({ code: "unavailable", connector: SECOND_DESK.name })
    expect(failures).toEqual([expect.stringContaining("MCP_URL_SECOND is not set")])
    expect((await callTool(TOOL, { queue: "first-line" })).structuredContent).toMatchObject({
      open: 37,
    })
    expect(liveLines(env, CONNECTORS)).toEqual([
      `the page reads ${new URL(desks.own.url).origin}/mcp (PAGE_TOOLS only)`,
      `the page reads ${SECOND_DESK.name} at no address: set MCP_URL_SECOND, or its sections fail`,
    ])
  })
})
