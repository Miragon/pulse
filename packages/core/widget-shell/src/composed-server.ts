/**
 * The composed-server boot; a root hands it only its module list and its cross-module wiring.
 * The order is load-bearing: config checks fail before any I/O, an unknown module name first;
 * OAuth from the env (`MCP_OAUTH_*`); one `resolveBoot`; the plugins from the active
 * modules, each recorded once through the module registry, the views primed once after the last
 * one; the request log first of all routes, metrics before the others (hono only counts later
 * routes), then the Host/Origin guard, then health (reachable by IP-addressed probes), fonts
 * behind the guard, the web app under `/app`, its sign-in and the web build read once at boot (only
 * with `MCP_WEB_CLIENT_ID` beside an OAuth provider), `/mcp` (the OAuth gate, then the MCP handler)
 * last. `listen()` serves it all
 * through the listener, so a target that is not its own normal form gets 404, a TRACE 405 and a
 * body over the cap 413 before any of them.
 */
import fs from "node:fs/promises"
import http from "node:http"
import type { AddressInfo } from "node:net"
import { McpHttpApp, type OAuthProvider, type ViewsManifest } from "./mcp-server.js"
import {
  composeModules,
  type ComposableModule,
  type ModuleComposition,
  type ModuleEntry,
  type ResolvedBoot,
  unguardedModules,
} from "./composition.js"
import { installHealthEndpoints } from "./health.js"
import { resolvePort } from "./host-boot.js"
import {
  describeHttpEdgePolicy,
  edgeRejection,
  HTTP_EDGE_ENV_VARS,
  installHttpEdgeGuard,
  pathOfTarget,
  resolveHttpEdgePolicy,
  type HttpEdgePolicy,
} from "./http-edge.js"
import { installMetrics } from "./metrics.js"
import { OAUTH_DEBUG_ENV_VAR, OAUTH_ENV_VARS, oauthFromEnv } from "./oauth-env.js"
import { describeOAuthTokens } from "./oauth-providers.js"
import { createBodyLimitedListener, type BodyLimitedListener } from "./node-listener.js"
import { fontAssetsCsp, installFontAssets } from "./font-assets.js"
import {
  EPHEMERAL_PLAN_KEY_WARNING,
  PLAN_KEYS_ENV_VAR,
  type PlanSigner,
  planSignerFromEnv,
} from "./plan-token.js"
import { installMcpRequestContext } from "./request-context.js"
import { REQUEST_LOG_LEVEL_ENV_VAR, requestLogLevelWarning } from "./request-log.js"
import { createModuleRegistry, type ModuleRegistrations } from "./tool-registration.js"
import { registeringWith } from "./tool-registrar.js"
import { endOpenWrites } from "./write-audit.js"
import { UNAUTHENTICATED_WRITES_ENV_VAR } from "./unauthenticated-writes.js"
import { viewPrelude } from "./protocol/view-name.js"
import { labelBootError } from "./boot-error.js"
import { failureText } from "./log-text.js"
import { installWebSignIn } from "./web/install.js"
import { describeWebSettings, readWebSettings, WEB_ENV_VARS } from "./web/settings.js"
import { readWebBuild } from "./web/static.js"

/** What the server reports as `serverInfo` (plus the `instructions` it advertises). */
export interface ComposedServerInfo {
  name: string
  /** Read it from the root's `package.json`; release-please keeps that current. */
  version: string
  title?: string
  description?: string
  websiteUrl?: string
  /** The root's preamble of the server `instructions`; the active modules' snippets follow it. */
  instructions?: string
}

export interface ComposedServerOptions<TShared extends object = object> {
  /** `serverInfo` and the instructions' preamble; `info.name` also prefixes every boot log line. */
  info: ComposedServerInfo
  /** The modules this server composes, in plugin and instruction order. */
  modules: readonly ComposableModule<TShared>[]
  /** Cross-module wiring: what the active modules hand each other. Absent: every plugin gets `{}`. */
  shared?: (entries: readonly ModuleEntry[]) => TShared
  bundle: { jsPath: string; cssPath?: string }
  /** Every setting the boot and the modules read; production passes `process.env` (the default). */
  env?: NodeJS.ProcessEnv
  /** Appended to the unknown-variable warning, e.g. where the variables are documented. */
  envVarHint?: string
  /** Installed INSTEAD of the provider the env names (a test's stub IdP). Production omits it. */
  oauth?: OAuthProvider
  /**
   * The web app's build, served under `/app` once `MCP_WEB_CLIENT_ID` turns the web app on:
   * `index.html`, `pages.json` (its page routes) and `assets/`. `MCP_WEB_DIR` overrides `dir`.
   */
  web?: { dir: string }
}

export interface ListenOptions {
  /** `0` binds an ephemeral port. */
  port?: number
  host?: string
  /**
   * Drain, then exit 0, on SIGTERM/SIGINT. A root that closes something of its own after the
   * drain (a connection pool) handles the signals itself: `await running.shutdown()`, then its own.
   */
  handleSignals?: boolean
  drainTimeoutMs?: number
  /** Bounds a request's upload (headers and body), not its response; Node's default is 300 s. */
  requestTimeoutMs?: number
}

export interface RunningServer {
  port: number
  url: string
  /**
   * Idempotent drain; refuses new connections at once, so a load balancer that routes until its
   * endpoint update lands (Kubernetes) needs a `preStop` sleep in front.
   */
  shutdown(): Promise<void>
}

export interface ComposedServer {
  /** The HTTP app `listen()` serves; a test can `fetch` it without a socket. */
  app: McpHttpApp
  boot: ResolvedBoot
  listen(options?: ListenOptions): Promise<RunningServer>
}

/** Below Fly's default 5 s kill timeout and Docker's 10 s stop grace. */
export const DEFAULT_DRAIN_TIMEOUT_MS = 4000

/** Far above any MCP client's upload, far below Node's 300 s default. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000

/**
 * What the boot itself reads: the listener's port and bind address, the HTTP edge, the OAuth
 * provider variables, the web app's sign-in, the module selection, the yes to its writes without
 * OAuth, the switch that logs why a bearer token was refused, the request-log level (the boot warns
 * at debug/trace) and the keys of the write plans' tokens.
 */
const BOOT_ENV_VARS: readonly string[] = [
  "PORT",
  "HOST",
  ...HTTP_EDGE_ENV_VARS,
  ...OAUTH_ENV_VARS,
  OAUTH_DEBUG_ENV_VAR,
  ...WEB_ENV_VARS,
  "MCP_ACTIVE_MODULES",
  UNAUTHENTICATED_WRITES_ENV_VAR,
  REQUEST_LOG_LEVEL_ENV_VAR,
  PLAN_KEYS_ENV_VAR,
]

const composeFor = <TShared>(
  label: string,
  modules: readonly ComposableModule<TShared>[],
  envVarHint?: string,
): ModuleComposition<TShared> =>
  composeModules<TShared>({
    label,
    modules,
    appEnvVars: BOOT_ENV_VARS,
    envVarHint,
  })

/** Every variable a boot over `modules` reads: the boot's own plus each module's `knownEnvVars`. */
export function composedEnvVars<TShared>(
  modules: readonly ComposableModule<TShared>[],
): ReadonlySet<string> {
  return composeFor("env", modules).knownEnvVars
}

const HEALTH_PATH = "/health"
const METRICS_PATH = "/metrics"
const EXEMPT_PATHS = [HEALTH_PATH, METRICS_PATH]

/**
 * The resource every token is bound to (RFC 8707), before the base path is appended: the
 * provider's own, else `MCP_URL`'s origin. The boot fails here without one, naming `MCP_URL`.
 */
function oauthResource(
  oauth: OAuthProvider | undefined,
  env: NodeJS.ProcessEnv,
  label: string,
): string | undefined {
  if (!oauth) return undefined
  if (oauth.resource !== undefined) return String(oauth.resource)
  const mcpUrl = env.MCP_URL?.trim()
  if (!mcpUrl) {
    throw new Error(
      `[${label}] OAuth needs MCP_URL, the server's public origin: tokens must carry <MCP_URL>/mcp in aud (RFC 8707).`,
    )
  }
  // `resolveHttpEdgePolicy` has validated it; one with a path fails in `resolveOAuthResource`.
  return new URL(mcpUrl).origin
}

function serverInstructions(info: ComposedServerInfo, modules?: string): string | undefined {
  const parts = [info.instructions?.trim(), modules]
  const text = parts.filter((part): part is string => Boolean(part)).join("\n\n")
  return text || undefined
}

function createServer(
  info: ComposedServerInfo,
  instructions: string | undefined,
  registrations: ModuleRegistrations,
  oauth: OAuthProvider | undefined,
  env: NodeJS.ProcessEnv,
  maxRequestBodySize: number,
): McpHttpApp {
  // The serving origin comes from the request or `MCP_URL`.
  return new McpHttpApp({
    ...(info.title ? { title: info.title } : {}),
    ...(info.websiteUrl ? { websiteUrl: info.websiteUrl } : {}),
    ...(info.description ? { description: info.description } : {}),
    ...(instructions ? { instructions } : {}),
    ...(oauth ? { oauth } : {}),
    name: info.name,
    version: info.version,
    registrations,
    env,
    maxRequestBodySize,
  })
}

/** A missing file only warns, so a dev server boots before the first bundle build. */
async function readBundleFile(filePath: string, label: string): Promise<string> {
  try {
    return await fs.readFile(filePath, "utf-8")
  } catch {
    console.warn(
      `[${label}] No widget bundle at ${filePath}: views render empty until the bundle is built and the server restarts.`,
    )
    return ""
  }
}

/** Runs once every plugin bound its views: all share ONE bundle, each behind its name's prelude. */
async function primeViews(
  server: McpHttpApp,
  viewNames: readonly string[],
  bundle: ComposedServerOptions["bundle"],
  label: string,
): Promise<void> {
  if (viewNames.length === 0) return
  const js = await readBundleFile(bundle.jsPath, label)
  const css = bundle.cssPath ? await readBundleFile(bundle.cssPath, label) : ""
  // The prelude names the view before the bundle runs (`mountViews` reads it).
  const manifest: ViewsManifest = Object.fromEntries(
    viewNames.map((name) => [name, { kind: "inline", js: viewPrelude(name) + js, css }]),
  )
  server.primeViews(manifest)
}

/** The one selection of this boot, with everything it logs: config checks fail before any I/O. */
function resolveSelection<TShared extends object>(
  options: ComposedServerOptions<TShared>,
  composition: ModuleComposition<TShared>,
  env: NodeJS.ProcessEnv,
) {
  const label = options.info.name
  // An unknown or repeated module name first, before the OAuth line could read like a healthy boot.
  composition.activeModules(env)
  const unread = composition.warnUnknownEnvVars(env)
  const edge = resolveHttpEdgePolicy(env)
  const oauth = options.oauth ?? oauthFromEnv(env, label, unread)
  const resource = oauthResource(oauth, env, label)
  const webSettings = readWebSettings(env, {
    provider: oauth,
    mcpUrl: env.MCP_URL,
    dir: options.web?.dir,
  })
  // readWebSettings refuses a web app without a provider, so `oauth` is set beside its settings;
  // the build is read now, so a missing one fails the boot before a line reads like a healthy one.
  const web =
    webSettings && oauth
      ? { settings: webSettings, provider: oauth, build: readWebBuild(webSettings.dir) }
      : undefined
  // A plan key that cannot be one fails here, before the boot log reads like a healthy one.
  const plans = planSignerFromEnv(env)
  // The same test `createServer` installs OAuth on: a boot is authenticated only with the bearer gate.
  const boot = composition.resolveBoot(env, { authenticated: Boolean(oauth) })
  composition.emitBootWarnings(env, { authenticated: boot.authenticated })
  const logLevel = requestLogLevelWarning(env)
  if (logLevel) console.warn(`[${label}] ${logLevel}`)
  composition.logEffectiveToolsets(boot)
  console.info(`[${label}] ${describeHttpEdgePolicy(edge)}`)
  if (webSettings) console.info(`[${label}] ${describeWebSettings(webSettings)}`)
  return { edge, oauth, resource, web, boot, plans }
}

/** Where a registered tool plans and its key is this process's own: what a replica refuses. */
function warnEphemeralPlans(plans: PlanSigner, label: string): void {
  if (plans.ephemeral && plans.tools.size > 0) {
    console.warn(`[${label}] ${EPHEMERAL_PLAN_KEY_WARNING}`)
  }
}

async function buildServer<TShared extends object>(
  options: ComposedServerOptions<TShared>,
  composition: ModuleComposition<TShared>,
  selection: ReturnType<typeof resolveSelection>,
  env: NodeJS.ProcessEnv,
): Promise<McpHttpApp> {
  const { info } = options
  const { boot, oauth, plans } = selection
  // The app reads the registry per request, so it may exist before the plugins register.
  const registry = createModuleRegistry(fontAssetsCsp(env), info.name)
  const app = createServer(
    info,
    serverInstructions(info, composition.instructions(boot)),
    registry,
    oauth,
    env,
    selection.edge.maxBodyBytes,
  )
  const shared = options.shared?.(boot.entries) ?? ({} as TShared)
  // Keyed by the entry, not the plugin's name: the warning names the module MCP_ACTIVE_MODULES lists.
  const unguarded = unguardedModules(boot)
  // Every tool that plans signs with the boot's keys, whichever registrar its module built.
  registeringWith(plans, () => {
    for (const entry of boot.entries) {
      const unguardedModule = unguarded.has(entry.app) ? entry.app : undefined
      for (const plugin of composition.pluginsFor([entry], shared, {
        authenticated: boot.authenticated,
      })) {
        registry.register(plugin, { unguardedModule })
      }
    }
  })
  warnEphemeralPlans(plans, info.name)
  registry.checkBindings()
  await primeViews(app, [...registry.views.keys()], options.bundle, info.name)
  app.checkReplay()
  return app
}

const displayHost = (host: string): string => {
  if (host === "0.0.0.0" || host === "::") return "localhost"
  return host.includes(":") ? `[${host}]` : host
}

async function settlesWithin(promise: Promise<void>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms)
  })
  try {
    return await Promise.race([promise.then(() => true as const), timeout])
  } finally {
    clearTimeout(timer)
  }
}

interface DrainContext {
  label: string
  app: McpHttpApp
  server: http.Server
  listener: BodyLimitedListener
  state: { draining: boolean }
  drainTimeoutMs: number
}

async function drain(ctx: DrainContext): Promise<void> {
  const { label, app, server, listener } = ctx
  ctx.state.draining = true
  console.info(`[${label}] Draining: ${listener.inFlight} request(s) in flight`)
  const closed = new Promise<void>((resolve) => server.close(() => resolve()))
  server.closeIdleConnections()
  if (!(await settlesWithin(listener.idle(), ctx.drainTimeoutMs))) {
    console.warn(
      `[${label}] Drain timed out after ${ctx.drainTimeoutMs}ms: closing ${listener.inFlight} request(s)`,
    )
  }
  // Before the close aborts them; also after a drain that found nothing in flight, since a write
  // whose client had left goes on without its request.
  endOpenWrites()
  // Closing the MCP handler before the sockets ends streams cleanly instead of resetting them.
  await app.close().catch((error: unknown) => console.error(`[${label}] close failed:`, error))
  server.closeAllConnections()
  await closed
}

/** The drain never rejects: a failing `app.close()` only logs, so the process exits 0 after it. */
function installSignalHandlers(shutdown: () => Promise<void>): void {
  // `once`: a second signal during the drain kills the process the default way.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => void shutdown().then(() => process.exit(0)))
  }
}

async function listen(
  ctx: Omit<DrainContext, "server" | "listener" | "drainTimeoutMs"> & {
    guard: HttpEdgePolicy
    env: NodeJS.ProcessEnv
  },
  options: ListenOptions,
): Promise<RunningServer> {
  const { label, app, guard, env } = ctx
  const host = options.host ?? (env.HOST?.trim() || "0.0.0.0")
  const port = options.port ?? resolvePort({ env, label })
  const listener = createBodyLimitedListener(app, {
    maxBodyBytes: guard.maxBodyBytes,
    maxInFlightBodyBytes: guard.maxInFlightBodyBytes,
    // The guard refuses these whatever their body says: never buffer it.
    refusedBeforeBody: (req) =>
      edgeRejection(
        {
          method: (req.method ?? "GET").toUpperCase(),
          path: pathOfTarget(req.url ?? "/"),
          host: req.headers.host,
          origin: req.headers.origin,
        },
        guard,
        EXEMPT_PATHS,
      ) !== undefined,
    onRefused: app.recordRefused,
    allowedMethods: app.allowedMethods,
    // What a route throws that is no error passes hono's handler (`routeFailed`): written alike.
    onError: (error) => console.error(`[${label}] request failed: ${failureText(error)}`),
  })
  const requestTimeout = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  const server = http.createServer(
    {
      requestTimeout,
      headersTimeout: requestTimeout,
      connectionsCheckingInterval: Math.min(requestTimeout, 5000),
    },
    listener,
  )
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, host, () => {
      server.off("error", reject)
      resolve()
    })
  })
  const bound = (server.address() as AddressInfo).port
  const url = `http://${displayHost(host)}:${bound}${app.basePath}`
  console.info(`[${label}] Listening on ${url}`)

  let draining: Promise<void> | undefined
  const shutdown = (): Promise<void> =>
    (draining ??= drain({
      ...ctx,
      server,
      listener,
      drainTimeoutMs: options.drainTimeoutMs ?? DEFAULT_DRAIN_TIMEOUT_MS,
    }))
  if (options.handleSignals) installSignalHandlers(shutdown)
  return { port: bound, url, shutdown }
}

async function boot<TShared extends object>(
  options: ComposedServerOptions<TShared>,
  composition: ModuleComposition<TShared>,
  env: NodeJS.ProcessEnv,
): Promise<ComposedServer> {
  const label = options.info.name
  const selection = resolveSelection(options, composition, env)
  const { edge, boot } = selection
  const guard = edge

  const app = await buildServer(options, composition, selection, env)
  // After the app accepted the resource and the issuer. An IdP set up for another audience or
  // caller claim gets a 401 on every call, so the boot names what the provider's gate checks.
  const resource = app.oauthResource
  if (selection.oauth && resource) {
    console.info(`[${label}] ${describeOAuthTokens(selection.oauth, resource)}`)
  }
  const state = { draining: false }

  installMcpRequestContext(app)
  installMetrics(app, { path: METRICS_PATH, token: edge.metricsToken })
  installHttpEdgeGuard(app, guard, { exemptPaths: EXEMPT_PATHS })
  installHealthEndpoints(app, { path: HEALTH_PATH, label, draining: () => state.draining })
  // Behind the guard: a font GET passes the Origin half, a foreign Host does not.
  installFontAssets(app, { label })
  // Behind the guard as well, and only beside a provider: its tokens are the gate's to verify.
  if (selection.web && resource) installWebSignIn(app, { ...selection.web, resource, label })

  return {
    app,
    boot,
    listen: (listenOptions = {}) =>
      listen({ label, app, guard, env, state }, listenOptions).catch((error: unknown) => {
        throw labelBootError(error, label)
      }),
  }
}

/**
 * Composes the modules, installs OAuth from the env and builds the plugins. Returns BEFORE
 * listening: the entry calls `listen()` (through `runComposedServer`), a test may fetch `app`
 * directly. A failed boot rejects with its error, which `runComposedServer` prints as one line
 * under the server's name.
 */
export async function createComposedServer<TShared extends object>(
  options: ComposedServerOptions<TShared>,
): Promise<ComposedServer> {
  const { info, env = process.env } = options
  try {
    const composition = composeFor(info.name, options.modules, options.envVarHint)
    return await boot(options, composition, env)
  } catch (error) {
    throw labelBootError(error, info.name)
  }
}
