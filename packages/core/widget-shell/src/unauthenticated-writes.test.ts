import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ALLOWED, compose, moduleOf } from "./composition.test-support.js"
import { stubOAuth } from "./composed-server.test-support.js"
import { createComposedServer, type ComposedServerOptions } from "./composed-server.js"

/** A boot without OAuth runs a toolset above a module's read-only floor only on the operator's yes. */

const AUTH0 = { MCP_URL: "https://pulse.example.com", MCP_OAUTH_AUTH0_DOMAIN: "tenant.auth0.com" }

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const warnings = () => vi.mocked(console.warn).mock.calls.map(([line]) => String(line))

const refusal = (toolsets: string) =>
  `[test-root] MCP_ACTIVE_MODULES asks for ${toolsets}, but no OAuth provider is configured, so anyone who reaches this server could write. ` +
  "Set one provider's MCP_OAUTH_* variables, or MCP_ALLOW_UNAUTHENTICATED_WRITES=true if only trusted callers reach it or a gateway in front of it terminates auth."

describe("resolveBoot: writes without OAuth need a yes", () => {
  it.each([
    ["alpha:operations", "alpha:operations"],
    ["alpha:admin,beta", "alpha:admin"],
    ["alpha:admin,beta:operations", "alpha:admin, beta:operations"],
  ])("refuses MCP_ACTIVE_MODULES=%s, naming %s and the two ways out", (value, named) => {
    const env = { MCP_ACTIVE_MODULES: value }
    expect(() => compose().resolveBoot(env)).toThrow(new Error(refusal(named)))
    expect(() => compose().resolveBoot({ ...env, ...ALLOWED })).not.toThrow()
    expect(() => compose().resolveBoot(env, { authenticated: true })).not.toThrow()
  })

  it.each([undefined, "all", "alpha:read-only,beta", "alpha:,beta:"])(
    "boots MCP_ACTIVE_MODULES=%j on the read-only floor without it",
    (value) => {
      expect(() => compose().resolveBoot({ MCP_ACTIVE_MODULES: value })).not.toThrow()
    },
  )

  it("asks nothing of a module without toolsets, which has no floor", () => {
    const { toolsets } = compose([moduleOf("alpha", { toolsets: undefined })]).resolveBoot({})
    expect(toolsets).toEqual([{ module: "alpha", source: "none" }])
  })

  it.each(["1", "yes", "TRUE", "on"])(
    "fails the boot on %j, with OAuth or without, on any toolset",
    (value) => {
      const env = { MCP_ALLOW_UNAUTHENTICATED_WRITES: value }
      const strict = 'MCP_ALLOW_UNAUTHENTICATED_WRITES must be exactly "true" or "false" (or unset)'
      expect(() => compose().resolveBoot(env)).toThrow(strict)
      expect(() => compose().resolveBoot(env, { authenticated: true })).toThrow(strict)
    },
  )

  it.each(["", "  ", "false", " false "])("takes %j for no yes", (value) => {
    const env = { MCP_ACTIVE_MODULES: "alpha:admin", MCP_ALLOW_UNAUTHENTICATED_WRITES: value }
    expect(() => compose().resolveBoot(env)).toThrow(refusal("alpha:admin"))
  })

  it("reads a padded true as the engine module's switch does", () => {
    const env = { MCP_ACTIVE_MODULES: "alpha:admin", MCP_ALLOW_UNAUTHENTICATED_WRITES: " true " }
    expect(() => compose().resolveBoot(env)).not.toThrow()
  })

  // Left on, it opens the server the day the provider's variables go missing.
  it("warns of the yes beside OAuth, where it changes nothing, and only there", () => {
    compose().resolveBoot({ MCP_ACTIVE_MODULES: "alpha:admin", ...ALLOWED })
    expect(warnings()).toEqual([])
    const boot = compose().resolveBoot(ALLOWED, { authenticated: true })
    expect(boot.toolsets.map(({ toolset }) => toolset)).toEqual(["operations", "operations"])
    expect(warnings()).toEqual([
      "[test-root] MCP_ALLOW_UNAUTHENTICATED_WRITES=true changes nothing beside an OAuth provider, but would open this server's writes to anyone who reaches it once the provider's MCP_OAUTH_* variables are gone: unset it.",
    ])
  })
})

describe("createComposedServer: no server opens for writes by accident", () => {
  const boot = (env: NodeJS.ProcessEnv, overrides: Partial<ComposedServerOptions> = {}) =>
    createComposedServer({
      info: { name: "test-root", version: "0.0.0" },
      modules: [moduleOf("alpha")],
      bundle: { jsPath: "/nonexistent/mcp-app.js" },
      env,
      ...overrides,
    })
  const toolsetsOf = async (booted: ReturnType<typeof boot>) =>
    (await booted).boot.toolsets.map(({ module, toolset }) => `${module}:${toolset}`)

  it("refuses a write toolset beside a missing provider, before it logs the toolsets", async () => {
    const env = { MCP_ACTIVE_MODULES: "alpha:admin" }
    await expect(boot(env)).rejects.toThrow(refusal("alpha:admin"))
    expect(console.info).not.toHaveBeenCalled()
  })

  it("boots it with the switch, and still says what an open server means", async () => {
    const env = { MCP_ACTIVE_MODULES: "alpha:admin", ...ALLOWED }
    expect(await toolsetsOf(boot(env))).toEqual(["alpha:admin"])
    expect(warnings()).toEqual([
      expect.stringContaining("(anyone who reaches this port gets that surface)"),
    ])
  })

  it("boots it under OAuth without the switch", async () => {
    const env = { MCP_ACTIVE_MODULES: "alpha:admin", ...AUTH0 }
    expect(await toolsetsOf(boot(env))).toEqual(["alpha:admin"])
    expect(
      await toolsetsOf(boot({ MCP_ACTIVE_MODULES: "alpha:admin" }, { oauth: stubOAuth() })),
    ).toEqual(["alpha:admin"])
  })

  it("boots read-only without anything", async () => {
    expect(await toolsetsOf(boot({}))).toEqual(["alpha:read-only"])
  })

  // The switch is no way around a misspelled provider: whoever set one of its variables wants OAuth.
  it.each([
    ["a misspelled prefix", "MCP_OAUTH_AUTHO_DOMAIN"],
    ["an extension of a variable", "MCP_OAUTH_AUTH0_DOMAIN_URL"],
  ])("refuses %s, with the switch and on the read-only floor too", async (_case, name) => {
    const stray = { [name]: "tenant.auth0.com" }
    const message = `${name} is no variable the server reads`
    await expect(boot(stray)).rejects.toThrow(message)
    await expect(boot({ MCP_ACTIVE_MODULES: "alpha:admin", ...ALLOWED, ...stray })).rejects.toThrow(
      message,
    )
    await expect(boot({ ...AUTH0, ...stray })).rejects.toThrow(message)
  })

  it("takes the inspector's callback, the debug switch and what a module reads", async () => {
    const module = moduleOf("alpha", {
      knownEnvVars: ["ALPHA_URL", "MCP_OAUTH_ALPHA_HINT"],
      referencedEnvVars: () => ["MCP_OAUTH_ALPHA_NAMED"],
    })
    const env = {
      MCP_OAUTH_CALLBACK_URL: "http://localhost:6274/oauth/callback",
      MCP_OAUTH_DEBUG: "1",
      MCP_OAUTH_ALPHA_HINT: "x",
      MCP_OAUTH_ALPHA_NAMED: "y",
    }
    const modules = [module] as unknown as ComposedServerOptions["modules"]
    expect(await toolsetsOf(boot(env, { modules }))).toEqual(["alpha:read-only"])
  })
})
