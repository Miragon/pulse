import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { ModulePlugin } from "./composition.js"
import type { RefusedRequest } from "./http-edge.js"
import { CAPABILITIES, McpHttpApp, type McpHttpAppConfig } from "./mcp-server.js"
import { createModuleRegistry } from "./tool-registration.js"
import { showToolBinding, viewResourceUri } from "./widget-tool-bindings.js"

/** The app on its own, without the boot: one view tool that fails on demand, and a plain tool. */

let log: MockInstance<(line: string) => void>

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const demo: ModulePlugin = {
  name: "demo",
  register: (server) => {
    server.registerTool(
      "demo_show_x",
      {
        title: "Demo",
        annotations: { readOnlyHint: true },
        ...showToolBinding("demo_show_x", "Demo"),
      },
      () => ({ content: [{ type: "text", text: "{}" }], structuredContent: { shown: true } }),
    )
    server.registerTool("demo_fail", { annotations: { readOnlyHint: true } }, () => ({
      content: [{ type: "text", text: "engine down" }],
      isError: true,
    }))
  },
}

function appOf(overrides: Partial<McpHttpAppConfig> = {}): McpHttpApp {
  const registrations = createModuleRegistry(undefined, "app-test")
  registrations.register(demo)
  return new McpHttpApp({
    name: "app-test",
    version: "0.0.0",
    registrations,
    env: {},
    ...overrides,
  })
}

const post = (app: McpHttpApp, message: object, headers: Record<string, string> = {}) =>
  app.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...headers,
      },
      body: JSON.stringify(message),
    }),
  )

async function call(app: McpHttpApp, method: string, params: Record<string, unknown> = {}) {
  const response = await post(app, { jsonrpc: "2.0", id: 1, method, params })
  const body = await response.text()
  const data = body.trimStart().startsWith("{")
    ? body
    : body
        .split("\n")
        .find((line) => line.startsWith("data: "))!
        .slice("data: ".length)
  return (JSON.parse(data) as { result: Record<string, unknown> }).result
}

describe("McpHttpApp: a path that is not its own normal form", () => {
  it("gets 404, counted and logged like a refusal of the listener", async () => {
    const app = appOf()
    const seen: RefusedRequest[] = []
    app.onRefused((refused) => seen.push(refused))
    const res = await app.fetch(new Request("http://localhost/mcp/"))
    expect(res.status).toBe(404)
    expect(await res.text()).toContain("not in its normal form")
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ method: "GET", target: "/mcp/", status: 404 })
    expect(log.mock.calls.at(-1)?.[0]).toMatch(/^GET \/mcp\/ 404 0ms ERROR Not found/)
  })

  it("reports a refusal of the listener to every hook, the log only if the app logs", () => {
    const app = appOf({ log: false })
    const seen: string[] = []
    app
      .onRefused(({ target }) => seen.push(`a ${target}`))
      .onRefused(({ target }) => seen.push(`b ${target}`))
    app.recordRefused({ method: "GET", target: "/./mcp", status: 404, message: "m" })
    expect(seen).toEqual(["a /./mcp", "b /./mcp"])
    expect(log).not.toHaveBeenCalled()
  })
})

describe("McpHttpApp", () => {
  it("serves a view only once its bundle is primed", async () => {
    const app = appOf()
    expect((await call(app, "resources/list")).resources).toEqual([])
    app.primeViews({ demo_show_x: { kind: "inline", js: "", css: "" } })
    const { resources } = (await call(app, "resources/list")) as { resources: { uri: string }[] }
    expect(resources.map(({ uri }) => uri)).toEqual([viewResourceUri("demo_show_x")])
  })

  it("stamps a view tool's result with its view, never an error's", async () => {
    const app = appOf()
    const shown = await call(app, "tools/call", { name: "demo_show_x", arguments: {} })
    expect(shown._meta).toMatchObject({ ui: { resourceUri: viewResourceUri("demo_show_x") } })
    const failed = await call(app, "tools/call", { name: "demo_fail", arguments: {} })
    expect(failed).toMatchObject({ isError: true })
    expect((failed._meta as Record<string, unknown> | undefined)?.ui).toBeUndefined()
  })

  it("announces the capabilities it serves", async () => {
    const result = await call(appOf(), "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "unit", version: "0" },
    })
    expect(result.capabilities).toEqual(CAPABILITIES)
    expect(CAPABILITIES.resources).not.toHaveProperty("subscribe")
  })

  // Honest: no resources/subscribe handler, so no subscribe bit.
  it("answers resources/subscribe as an unknown method", async () => {
    const response = await post(appOf(), {
      jsonrpc: "2.0",
      id: 2,
      method: "resources/subscribe",
      params: { uri: viewResourceUri("demo_show_x") },
    })
    expect(await response.text()).toContain('"code":-32601')
  })

  // One line per request, a failure's text included.
  it("logs a failed MCP request with its error text", async () => {
    const tools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    await post(appOf(), tools, { accept: "application/json" })
    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/^tools\/list \/mcp 406 client=unknown \d+ms ERROR Not Acceptable: /),
    )
  })

  it("logs nothing with log: false", async () => {
    await call(appOf({ log: false }), "tools/list")
    expect(log).not.toHaveBeenCalled()
  })

  // A root that hands no env gets process.env, the level included.
  it("reads MCP_LOG_LEVEL from process.env without an env of its own", async () => {
    vi.stubEnv("MCP_LOG_LEVEL", "debug")
    await call(appOf({ env: undefined }), "tools/call", {
      name: "demo_show_x",
      arguments: {},
    })
    await vi.waitFor(() =>
      expect(log).toHaveBeenCalledWith(
        expect.stringMatching(
          /^tools\/call demo_show_x \/mcp 200 client=unknown \d+ms \{\} -> \{"shown":true\}$/,
        ),
      ),
    )
  })

  it("closes cleanly before it served anything", async () => {
    await expect(appOf().close()).resolves.toBeUndefined()
  })
})

// Hono's own handler prints a route's error as it is, so a caller's text in its message could
// start a line of the log (#942): the app writes it as every failure, by the log's failureText.
describe("McpHttpApp: a route that throws", () => {
  const forged = "bad host\n[app-test] forged entry x"

  it.each([true, false])(
    "answers 500 and logs the error on one entry of the server's, log %s",
    async (logged) => {
      const failed = vi.spyOn(console, "error").mockImplementation(() => {})
      const app = appOf({ log: logged }).get("/boom", () => {
        throw new Error(forged)
      })
      const response = await app.fetch(new Request("http://localhost/boom"))
      expect(response.status).toBe(500)
      expect(await response.text()).toBe("Internal Server Error")
      expect(failed).toHaveBeenCalledTimes(1)
      const args: unknown[] = failed.mock.calls[0] ?? []
      expect(args).toHaveLength(1)
      const [head, second, ...stack] = String(args[0]).split("\n")
      expect(head).toBe("[app-test] route failed: Error: bad host")
      expect(second).toBe("  [app-test] forged entry\\u2028x")
      expect(stack.length).toBeGreaterThan(0)
      expect(stack.every((line) => line.startsWith("  "))).toBe(true)
    },
  )

  it("keeps the answer of an error that carries its own and logs nothing, as hono does", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => {})
    const refusal = Object.assign(new Error("teapot"), {
      getResponse: () => new Response("short and stout", { status: 418 }),
    })
    const app = appOf({ log: false }).get("/teapot", () => {
      throw refusal
    })
    const response = await app.fetch(new Request("http://localhost/teapot"))
    expect(response.status).toBe(418)
    expect(await response.text()).toBe("short and stout")
    expect(failed).not.toHaveBeenCalled()
  })
})

// The listener's 405 names what a path takes: it reads the router's own patterns, so a route
// with a parameter or a wildcard is named like a literal one, and a POST route like a GET route.
describe("McpHttpApp.allowedMethods", () => {
  const ok = () => new Response("ok")

  it("names the methods of every get and post route whose pattern takes the path", () => {
    const app = appOf()
    app.get("/a", ok).post("/a", ok).post("/b", ok).get("/c/:id", ok).get("/d/*", ok)
    expect(app.allowedMethods("/a")).toBe("GET, HEAD, POST")
    expect(app.allowedMethods("/b")).toBe("POST")
    expect(app.allowedMethods("/c/42")).toBe("GET, HEAD")
    expect(app.allowedMethods("/c/42/x")).toBe("")
    expect(app.allowedMethods("/c")).toBe("")
    expect(app.allowedMethods("/d/x/y")).toBe("GET, HEAD")
    expect(app.allowedMethods("/mcp")).toBe("POST")
  })

  // hono's router reads a trailing /* as optional: `/d/*` answers `/d` and `/d/` too.
  it("reads a trailing /* as hono does: the path without it, with its slash, or below it", () => {
    const app = appOf()
    app.get("/d/*", ok).post("/e/f/*", ok)
    for (const path of ["/d", "/d/", "/d/x", "/d/x/y"]) {
      expect(app.allowedMethods(path), path).toBe("GET, HEAD")
    }
    for (const path of ["/e/f", "/e/f/", "/e/f/x"]) {
      expect(app.allowedMethods(path), path).toBe("POST")
    }
    for (const path of ["/dx", "/e", "/e/fx", "/x"]) {
      expect(app.allowedMethods(path), path).toBe("")
    }
  })

  it("reads /* as every path", () => {
    const app = appOf()
    app.get("/*", ok)
    for (const path of ["/", "/x", "/x/y"]) {
      expect(app.allowedMethods(path), path).toBe("GET, HEAD")
    }
  })

  it("reads a pattern's literal segments literally", () => {
    const app = appOf()
    app.get("/v1.0/x", ok)
    expect(app.allowedMethods("/v1.0/x")).toBe("GET, HEAD")
    expect(app.allowedMethods("/v1x0/x")).toBe("")
  })

  it("names nothing for a path only a middleware takes", () => {
    const app = appOf()
    app.use("*", async (_c, next) => {
      await next()
    })
    expect(app.allowedMethods("/anything")).toBe("")
  })

  it("has no resource without OAuth", () => {
    expect(appOf().oauthResource).toBeUndefined()
  })
})

describe("McpHttpApp.toolConfig", () => {
  it("gives what the boot recorded of a tool it serves: its annotations and its _meta", () => {
    const config = appOf().toolConfig("demo_show_x")
    expect(config?.annotations).toEqual({ readOnlyHint: true })
    expect(config?._meta?.["openai/widgetAccessible"]).toBe(true)
    expect(appOf().toolConfig("demo_fail")?._meta).toBeUndefined()
  })

  it("knows no tool this boot does not serve", () => {
    expect(appOf().toolConfig("demo_unknown")).toBeUndefined()
  })
})
