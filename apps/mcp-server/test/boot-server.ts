import path from "node:path"
import { vi } from "vitest"
import type { McpHttpApp } from "@miragon/pulse-widget-shell/server"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import {
  composedEnvVars,
  type ComposedServer,
  type RunningServer,
} from "@miragon/pulse-widget-shell/server"
import { createApp } from "../src/app.js"
import { MODULES } from "../src/setup.js"
import { startRealm } from "./realm.js"

const FIXTURE_JS = path.join(import.meta.dirname, "fixtures", "mcp-app.js")

/**
 * What a developer's shell may export that no setting reads: the former JSON variable `MCP_OAUTH`,
 * of which the boot only warns, and an unread `MCP_OAUTH_*`, which it refuses.
 */
const STRAY = /^MCP_OAUTH(?:$|_)/

/**
 * The env every in-process boot starts from: EVERY variable the server reads is cleared (the
 * boot's own, OAuth's and each module's slice, `composedEnvVars(MODULES)`) plus every stray name
 * above; then a dead engine URL (nothing may reach a real engine) and `env` are
 * applied. Derived, not hand-listed: a toolset, an engine source, an edge override or an OAuth
 * provider exported in the developer's shell changes the surface under test.
 * `vi.unstubAllEnvs()` undoes it.
 */
export function stubNeutralEnv(env: Record<string, string | undefined> = {}): void {
  const strays = Object.keys(process.env).filter((name) => STRAY.test(name))
  const cleared = [...composedEnvVars(MODULES), ...strays]
  for (const name of cleared) vi.stubEnv(name, undefined)
  for (const [name, value] of Object.entries({ ENGINE_BASE_URL: "http://localhost:1", ...env })) {
    vi.stubEnv(name, value)
  }
}

/** Modern-envelope MCP client against the in-process server, with `authorization` where given. */
async function connectClient(port: number, authorization?: string): Promise<Client> {
  const client = new Client({ name: "e2e-test", version: "0.0.0" })
  const requestInit = authorization === undefined ? {} : { headers: { authorization } }
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), { requestInit }),
  )
  return client
}

/** The yes a boot without OAuth needs for a toolset above read-only; here only the test reaches it. */
const UNAUTHENTICATED = { MCP_ALLOW_UNAUTHENTICATED_WRITES: "true" }

/** The public URL a signed-in boot names: its tokens' audience is its `/mcp`. */
const SIGNED_IN_URL = "http://localhost"

export interface BootedServer {
  app: McpHttpApp
  composed: ComposedServer
  running: RunningServer
  client: Client
  port: number
  /** Stops client + server (graceful drain) and restores the env. */
  close(): Promise<void>
}

export interface BootOptions {
  /**
   * Over the neutral env: a wider surface is an explicit `MCP_ACTIVE_MODULES` suffix, which a boot
   * that is not `signedIn` gets allowed.
   */
  env?: Record<string, string | undefined>
  /**
   * Under OAuth: the boot verifies tokens against a loopback Keycloak realm (realm.ts), and the
   * client calls as `demo` with one of its tokens, so a Camunda 8 profile may take writes.
   */
  signedIn?: boolean
}

/**
 * Boots the REAL composition (`createApp` from `src/app.ts`, exactly what
 * `src/index.ts` runs: selection, plugins, the Host/Origin guard, the
 * operational routes, the body-capped listener) on an ephemeral loopback
 * port, with a stand-in widget bundle.
 */
export async function bootServer(options: BootOptions = {}): Promise<BootedServer> {
  const realm = options.signedIn === true ? await startRealm() : undefined
  const auth =
    realm === undefined
      ? UNAUTHENTICATED
      : {
          MCP_URL: SIGNED_IN_URL,
          MCP_OAUTH_KEYCLOAK_SERVER_URL: realm.url,
          MCP_OAUTH_KEYCLOAK_REALM: "platform",
        }
  stubNeutralEnv({ ...auth, ...options.env })
  const composed = await createApp(process.env, { bundle: { jsPath: FIXTURE_JS } })
  const running = await composed.listen({
    port: 0,
    host: "127.0.0.1",
    drainTimeoutMs: 1000,
  })
  const token = realm?.sign({ aud: `${SIGNED_IN_URL}/mcp`, sub: "demo" })
  const client = await connectClient(running.port, token && `Bearer ${token}`)
  return {
    app: composed.app,
    composed,
    running,
    client,
    port: running.port,
    async close() {
      await client.close()
      await running.shutdown()
      await realm?.close()
      vi.unstubAllEnvs()
    },
  }
}
