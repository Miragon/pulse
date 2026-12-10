/**
 * What the boot hands each module of itself (`ModuleBoot`): whether it installed OAuth, read from
 * the provider it installed, so a module that offers a write only to callers who sign in (the
 * engine module's writable Camunda 8 cluster) never reads `MCP_OAUTH_*` and fails closed without
 * a provider.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ComposableModule, ModuleBoot } from "./composition.js"
import { createComposedServer } from "./composed-server.js"
import { compose, moduleOf } from "./composition.test-support.js"
import { oauthCustomProvider } from "./oauth-providers.js"
import { createToolsetVocabulary } from "./toolsets.js"

const ISSUER = "https://idp.example.test"

/** A provider whose verifier is never asked: the boot only installs it. */
const provider = () =>
  oauthCustomProvider({
    resource: "http://localhost/mcp",
    oauthMetadata: {
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/a`,
      token_endpoint: `${ISSUER}/t`,
      response_types_supported: ["code"],
    },
    createTokenVerifier: () => ({
      verifyAccessToken: () => Promise.reject(new Error("never asked")),
    }),
    mapAuthInfo: () => ({ user: { id: "u" }, payload: { sub: "u" }, permissions: [] }),
  })

/** A module that notes the boot each hook gets. */
function noting() {
  const seen: { warnings?: ModuleBoot; instructions?: ModuleBoot; plugin?: ModuleBoot } = {}
  const module: ComposableModule<object> = {
    name: "alpha",
    configFromEnv: () => ({}),
    knownEnvVars: [],
    toolsets: createToolsetVocabulary("alpha", ["read-only", "operations"] as const, "read-only"),
    bootWarnings: (_env, boot) => {
      seen.warnings = boot
      return []
    },
    instructions: (_config, boot) => {
      seen.instructions = boot
      return undefined
    },
    createPlugin: (_config, _shared, boot) => {
      seen.plugin = boot
      return { name: "alpha", register: () => {} }
    },
  }
  return { module, seen }
}

const INFO = { name: "boot-test", version: "1.0.0", title: "Boot Test" }

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the boot each module gets", () => {
  it("is authenticated where the boot installed a provider, in its warnings, instructions and plugin", async () => {
    const { module, seen } = noting()
    await createComposedServer({
      info: INFO,
      modules: [module],
      bundle: { jsPath: "/nonexistent/mcp-app.js" },
      oauth: provider(),
      env: {},
    })
    expect(seen).toEqual({
      warnings: { authenticated: true },
      instructions: { authenticated: true },
      plugin: { authenticated: true },
    })
  })

  it("is unauthenticated without one, whatever MCP_OAUTH_* holds that installs nothing", async () => {
    const { module, seen } = noting()
    await createComposedServer({
      info: INFO,
      modules: [module],
      bundle: { jsPath: "/nonexistent/mcp-app.js" },
      env: { MCP_OAUTH: "yes" },
    })
    expect(seen).toEqual({
      warnings: { authenticated: false },
      instructions: { authenticated: false },
      plugin: { authenticated: false },
    })
  })
})

// The starter's contract test reads a module's instructions with the config alone
// (templates/composed-server), so the boot stays optional for a caller: a call without it compiles
// and reaches the module, which reads them as on a boot without OAuth.
describe("a module's instructions read with the config alone", () => {
  it("reach the module without a boot", () => {
    const { module, seen } = noting()
    module.instructions?.({})
    expect(seen).toEqual({ instructions: undefined })
  })
})

describe("a composition asked without the boot", () => {
  it("hands each module an unauthenticated one, so a module fails closed", () => {
    const boots: ModuleBoot[] = []
    const alpha = moduleOf("alpha", {
      bootWarnings: (_env, boot) => {
        boots.push(boot)
        return []
      },
      createPlugin: (_config, _shared, boot) => {
        boots.push(boot)
        return { name: "alpha", register: () => {} }
      },
    })
    const composition = compose([alpha])
    composition.emitBootWarnings({})
    composition.pluginsFor(composition.resolveBoot({}).entries, { tag: "shared" })
    expect(boots).toEqual([{ authenticated: false }, { authenticated: false }])
  })
})
