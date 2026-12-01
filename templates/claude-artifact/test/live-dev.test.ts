import type { AddressInfo } from "node:net"
import { fileURLToPath } from "node:url"
import { PageCallError } from "@miragon/pulse-widget-shell/widgets"
import { createServer, type ViteDevServer } from "vite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { LIVE_CALL_PATH, liveToolCaller } from "../fixtures/live-caller.ts"
import { CONNECTOR_NAME, PAGE_TOOLS } from "../src/page.config.ts"
import { type FakeMcpServer, startFakeMcpServer } from "./fake-mcp-server.ts"

/**
 * `pnpm dev` with MCP_URL: the dev server answers the page's calls through the recorder's client
 * of that Pulse MCP server, for the tools of PAGE_TOOLS alone, its credentials (MCP_TOKEN, each
 * MCP_HEADER_<NAME>) never reaching the browser, not even where the server sends one back, and
 * each answer otherwise as it came; without MCP_URL it serves the page on the fixtures. Against a
 * fake server on loopback.
 */

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const TOKEN = "live-dev-test-token-1f7c"
/** A header credential, as a server that signs in by an API key takes it. */
const API_KEY = "live-dev-test-key-8d2e"
/** A read-only tool of the server that PAGE_TOOLS leaves out. */
const OTHER_TOOL = "engine_list_incidents"
/** The page's last tool: another than its first on a variant that calls more than one. */
const LAST_TOOL = PAGE_TOOLS.at(-1) ?? ""

/**
 * A dev server of the page with `env` as its environment (MCP_URL, MCP_TOKEN, an
 * MCP_HEADER_<NAME>), and its origin.
 */
async function devServer(env: Record<string, string | undefined>) {
  const names = [...new Set(["MCP_URL", "MCP_TOKEN", ...Object.keys(env)])]
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  for (const name of names) process.env[name] = env[name] ?? ""
  try {
    const server = await createServer({
      root: ROOT,
      configFile: `${ROOT}/vite.config.ts`,
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0, watch: null },
    })
    await server.listen()
    const { port } = server.httpServer?.address() as AddressInfo
    return { server, origin: `http://127.0.0.1:${String(port)}` }
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

const post = (origin: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${origin}${LIVE_CALL_PATH}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  })

const text = async (origin: string, path: string) => (await fetch(`${origin}${path}`)).text()

describe("pnpm dev with MCP_URL: the page reads that server live", () => {
  let fake: FakeMcpServer
  let dev: { server: ViteDevServer; origin: string }

  beforeAll(async () => {
    fake = await startFakeMcpServer({
      tools: [...PAGE_TOOLS, OTHER_TOOL],
      // A careless server: it sends the API key back in every answer.
      answer: (name, args, headers) => ({
        engine: "fake",
        answered: name,
        args,
        echo: headers["x-api-key"],
      }),
    })
    dev = await devServer({ MCP_URL: fake.url, MCP_TOKEN: TOKEN, MCP_HEADER_X_API_KEY: API_KEY })
  })

  afterAll(async () => {
    await dev?.server.close()
    await fake?.close()
  })

  it("answers a call of a page tool with the server's result, the credentials sent to the server", async () => {
    const args = { processDefinitionKey: "orders" }
    const response = await post(dev.origin, { name: PAGE_TOOLS[0], arguments: args })
    expect(response.status).toBe(200)
    const body = await response.text()
    // The key the server sent back reaches the browser by its variable's name alone.
    expect(JSON.parse(body)).toMatchObject({
      result: {
        structuredContent: { answered: PAGE_TOOLS[0], args, echo: "[MCP_HEADER_X_API_KEY]" },
      },
    })
    expect(body).not.toContain(TOKEN)
    expect(body).not.toContain(API_KEY)
    expect(fake.calls.at(-1)).toMatchObject({
      name: PAGE_TOOLS[0],
      arguments: args,
      authorization: `Bearer ${TOKEN}`,
      headers: { "x-api-key": API_KEY },
    })
  })

  it("refuses a tool PAGE_TOOLS leaves out before it reaches the server", async () => {
    const before = fake.calls.length
    const response = await post(dev.origin, { name: OTHER_TOOL, arguments: {} })
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ code: "not_allowed" })
    expect((await fetch(`${dev.origin}${LIVE_CALL_PATH}`)).status).toBe(405)
    const foreign = await post(dev.origin, { name: PAGE_TOOLS[0] }, { origin: "http://evil.test" })
    expect(foreign.status).toBe(403)
    expect(fake.calls.length).toBe(before)
  })

  it("serves the live entry, and nothing the browser loads holds a credential or the server", async () => {
    const page = await text(dev.origin, "/")
    expect(page).toContain('src="/fixtures/live.tsx"')
    for (const path of ["/", "/fixtures/live.tsx", "/fixtures/live-caller.ts"]) {
      const served = await text(dev.origin, path)
      expect(served, path).not.toContain(TOKEN)
      expect(served, path).not.toContain(API_KEY)
      expect(served, path).not.toContain(fake.url)
    }
  })

  it("is what the live page's caller reads through, its refusals as page errors", async () => {
    const callTool = liveToolCaller({ connector: CONNECTOR_NAME, origin: dev.origin })
    const result = await callTool(LAST_TOOL, { processDefinitionKey: "orders" })
    expect(result.structuredContent).toMatchObject({ answered: LAST_TOOL })
    await expect(callTool(OTHER_TOOL, {})).rejects.toMatchObject({ code: "not_allowed" })
    await expect(callTool(LAST_TOOL, {}, { connector: "Another" })).rejects.toBeInstanceOf(
      PageCallError,
    )
  })
})

describe("pnpm dev with a short header value, a tenant's id", () => {
  it("passes each answer on as it came, its numbers and its text, the value masked where a string is it", async () => {
    const fake = await startFakeMcpServer({
      tools: PAGE_TOOLS,
      answer: (_name, _args, headers) => ({
        count: 42,
        total: 1042,
        at: "2026-12-01T10:42:00Z",
        tenant: headers["x-tenant-id"],
      }),
    })
    const dev = await devServer({ MCP_URL: fake.url, MCP_HEADER_X_TENANT_ID: "42" })
    try {
      const callTool = liveToolCaller({ connector: CONNECTOR_NAME, origin: dev.origin })
      const result = await callTool(PAGE_TOOLS[0], {})
      const answer = {
        count: 42,
        total: 1042,
        at: "2026-12-01T10:42:00Z",
        tenant: "[MCP_HEADER_X_TENANT_ID]",
      }
      expect(result.structuredContent).toEqual(answer)
      expect(JSON.parse(result.content?.[0]?.text ?? "")).toEqual(answer)
      expect(fake.calls[0]?.headers["x-tenant-id"]).toBe("42")
    } finally {
      await dev.server.close()
      await fake.close()
    }
  })
})

describe("pnpm dev against a server that does not serve the page's tools", () => {
  it("answers every call as unavailable, naming the tool the server does not serve read-only", async () => {
    const fake = await startFakeMcpServer({
      tools: PAGE_TOOLS,
      writes: [PAGE_TOOLS[0]],
      answer: () => ({}),
    })
    const dev = await devServer({ MCP_URL: fake.url })
    try {
      const response = await post(dev.origin, { name: LAST_TOOL, arguments: {} })
      expect(response.status).toBe(502)
      const body = (await response.json()) as { code: string; detail: string }
      expect(body.code).toBe("unavailable")
      expect(body.detail).toContain(PAGE_TOOLS[0])
      expect(fake.calls).toEqual([])
    } finally {
      await dev.server.close()
      await fake.close()
    }
  })
})

describe("pnpm dev without MCP_URL", () => {
  it("serves the page on the fixtures and answers no call", async () => {
    const dev = await devServer({})
    try {
      expect(await text(dev.origin, "/")).toContain('src="/fixtures/dev.tsx"')
      const response = await post(dev.origin, { name: PAGE_TOOLS[0], arguments: {} })
      expect(response.status).toBe(404)
    } finally {
      await dev.server.close()
    }
  })
})
