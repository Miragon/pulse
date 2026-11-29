/**
 * DNS-rebinding protection (Origin validation is a MUST of MCP Streamable HTTP) as two allow-lists:
 * `Host` on every request (a rebinding page arrives under the ATTACKER's hostname), `Origin` on
 * requests that can change something (not GET, HEAD or a CORS preflight) carrying one; requests
 * without `Origin` pass, since non-browser MCP clients never send one. The boot's own guard, in
 * front of everything but the operational routes, which probes reach by container IP.
 */

import { LOOPBACK_HOSTS } from "@miragon/pulse-profile"

/**
 * 4 MiB bounds ONE request; a JSON body parses into a heap graph up to ~20× its size, so the
 * in-flight budget below bounds the total. Both hold before the OAuth gate runs.
 */
export const DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024

/** In cap-sized bodies held by requests whose response is still open; past it a request gets 503. */
export const IN_FLIGHT_BODY_MULTIPLE = 4

export const HTTP_EDGE_ENV_VARS = [
  "MCP_URL",
  "MCP_ALLOWED_HOSTS",
  "MCP_ALLOWED_ORIGINS",
  "MCP_MAX_BODY_BYTES",
  "MCP_METRICS_TOKEN",
] as const

/** `"*"` is an explicit opt-out for edges that validate themselves. */
type AllowList = readonly string[] | "*"

export interface HttpEdgePolicy {
  allowedHosts: AllowList
  /** An entry with a scheme is an exact origin, a bare entry a hostname on any scheme/port. */
  allowedOrigins: AllowList
  maxBodyBytes: number
  maxInFlightBodyBytes: number
  /** Unset = open. */
  metricsToken?: string
}

function listFrom(raw: string | undefined): string[] | "*" {
  const entries = (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  return entries.includes("*") ? "*" : entries
}

function hostnameOf(entry: string, variable: string): string {
  try {
    return new URL(entry.includes("://") ? entry : `http://${entry}`).hostname
  } catch {
    throw new Error(`${variable}: "${entry}" is not a hostname`)
  }
}

function originEntryOf(entry: string, variable: string): string {
  if (!entry.includes("://")) return hostnameOf(entry, variable)
  let origin: string
  try {
    origin = new URL(entry).origin
  } catch {
    origin = "null"
  }
  if (origin === "null") throw new Error(`${variable}: "${entry}" is not an origin`)
  return origin
}

function publicUrl(raw: string | undefined): URL | undefined {
  const value = raw?.trim()
  if (!value) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`MCP_URL "${value}" is not an absolute URL`)
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`MCP_URL "${value}" must be an http(s) URL`)
  }
  return url
}

function maxBodyBytesFrom(raw: string | undefined): number {
  const value = raw?.trim()
  if (!value) return DEFAULT_MAX_BODY_BYTES
  const bytes = Number(value)
  if (!Number.isSafeInteger(bytes) || bytes < 1) {
    throw new Error(`MCP_MAX_BODY_BYTES "${value}" must be a positive integer (bytes)`)
  }
  return bytes
}

/** Each list holds the loopback hosts (Pulse's one definition): a loopback caller is the machine. */
function withDerived(
  list: string[] | "*",
  derived: string | undefined,
  normalize: (entry: string) => string,
): AllowList {
  if (list === "*") return "*"
  const entries = [...LOOPBACK_HOSTS, ...(derived ? [derived] : []), ...list.map(normalize)]
  return [...new Set(entries)]
}

/** Invalid values fail the boot instead of silently widening (or narrowing) the edge. */
export function resolveHttpEdgePolicy(env: NodeJS.ProcessEnv = process.env): HttpEdgePolicy {
  const url = publicUrl(env.MCP_URL)
  const metricsToken = env.MCP_METRICS_TOKEN?.trim()
  const maxBodyBytes = maxBodyBytesFrom(env.MCP_MAX_BODY_BYTES)
  return {
    allowedHosts: withDerived(listFrom(env.MCP_ALLOWED_HOSTS), url?.hostname, (entry) =>
      hostnameOf(entry, "MCP_ALLOWED_HOSTS"),
    ),
    allowedOrigins: withDerived(listFrom(env.MCP_ALLOWED_ORIGINS), url?.origin, (entry) =>
      originEntryOf(entry, "MCP_ALLOWED_ORIGINS"),
    ),
    maxBodyBytes,
    maxInFlightBodyBytes: IN_FLIGHT_BODY_MULTIPLE * maxBodyBytes,
    ...(metricsToken ? { metricsToken } : {}),
  }
}

const formatBytes = (bytes: number): string => {
  const [unit, size] = bytes >= 1024 * 1024 ? ["MiB", 1024 * 1024] : ["KiB", 1024]
  if (bytes < 1024) return `${bytes} bytes`
  return `${Number((bytes / size).toFixed(2))} ${unit}`
}

/**
 * So a 403 in the field is explainable from the log. The body cap sits in the boot's own listener
 * (`createBodyLimitedListener`), which every boot starts, the dev loop included.
 */
export function describeHttpEdgePolicy(policy: HttpEdgePolicy): string {
  const list = (allowList: AllowList) =>
    allowList === "*" ? "any (validation off)" : allowList.join(", ")
  return (
    `HTTP edge: hosts ${list(policy.allowedHosts)}; origins ${list(policy.allowedOrigins)}; ` +
    `max body ${formatBytes(policy.maxBodyBytes)} (${formatBytes(policy.maxInFlightBodyBytes)} in flight); ` +
    `/metrics ${policy.metricsToken ? "token-protected" : "open"}`
  )
}

export function hostRejection(
  host: string | undefined,
  policy: HttpEdgePolicy,
): string | undefined {
  if (policy.allowedHosts === "*") return undefined
  if (!host) return "missing Host header"
  let hostname: string
  try {
    hostname = new URL(`http://${host}`).hostname
  } catch {
    return `invalid Host header "${host}"`
  }
  if (policy.allowedHosts.includes(hostname)) return undefined
  return (
    `Host "${hostname}" is not allowed (DNS-rebinding protection). Set MCP_URL to the ` +
    `server's public URL, or add the hostname to MCP_ALLOWED_HOSTS.`
  )
}

export function originRejection(
  origin: string | undefined,
  method: string,
  policy: HttpEdgePolicy,
): string | undefined {
  if (policy.allowedOrigins === "*" || !origin) return undefined
  // Sandboxed view iframes send `Origin: null` on asset GETs. A preflight changes nothing either:
  // a browser on a foreign origin reads the discovery documents' CORS answer, never `/mcp`'s.
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return undefined
  let url: URL | undefined
  try {
    url = new URL(origin)
  } catch {
    url = undefined
  }
  const allowed =
    url !== undefined &&
    url.origin !== "null" &&
    policy.allowedOrigins.some((entry) =>
      entry.includes("://") ? entry === url.origin : entry === url.hostname,
    )
  if (allowed) return undefined
  return (
    `Origin "${origin}" is not allowed (DNS-rebinding protection). Add it to ` +
    `MCP_ALLOWED_ORIGINS if a browser app on that origin should reach this server.`
  )
}

/** The path of a request target as sent, before any URL parser; a query stays the app's. */
export const pathOfTarget = (target: string): string => target.split("?", 1)[0]

/**
 * Whether a request target (`req.url`, before any URL parser) names one path only: origin-form,
 * no empty segment, and nothing a URL parser rewrites (`.` and `..` in any `%2e` spelling, `\`, a
 * fragment). A path rule in front of the server then reads the path the routes read. A `Request`'s
 * URL has been through that parser, so only the listener can see all of this; the app checks what
 * is left of it.
 */
export function isNormalTarget(target: string): boolean {
  const path = pathOfTarget(target)
  if (!path.startsWith("/") || path.includes("//") || (path !== "/" && path.endsWith("/"))) {
    return false
  }
  return new URL(`http://h${path}`).pathname === path
}

export const NOT_NORMAL_TARGET =
  "Not found: the request path is not in its normal form (no dot or empty segment, no backslash, no fragment, no absolute URL)."

/**
 * The SDK's bridge builds a request's URL as `http://<Host><target>`, so a `Host` holding a path
 * (`h/mcp?`) replaces the target's, an empty one (`http:///h/mcp`) turns its first segment into the
 * host, one with credentials or that is no host at all fails the `Request` with a stack in the log,
 * the credentials with it. Absent, the bridge says `localhost` and the guard decides.
 */
export function isUsableHost(host: string | undefined): boolean {
  if (host === undefined) return true
  return /^[^/\\?#@]+$/.test(host) && URL.canParse(`http://${host}`)
}

export const NOT_A_HOST = "Bad request: the Host header is empty or names no host and port."

/**
 * The methods the Fetch standard forbids a `Request`: the SDK's bridge would fail on one with a 500
 * and a stack in the log, whoever sends it. Only TRACE gets that far. Node's parser answers TRACK
 * 400 itself and closes a CONNECT's socket unanswered, with nothing listening for its `connect`
 * event; neither reaches the listener, the log or a counter.
 */
const METHODS_NO_REQUEST_CARRIES: ReadonlySet<string> = new Set(["CONNECT", "TRACE", "TRACK"])

export const isUsableMethod = (method: string): boolean => !METHODS_NO_REQUEST_CARRIES.has(method)

export const METHOD_REFUSED =
  "Method not allowed: this server takes no CONNECT, TRACE or TRACK request."

/** A request answered in front of the routes, which no middleware saw. */
export interface RefusedRequest {
  method: string
  /** As sent, so as the caller chose it: the log's to clean, never a metric label. */
  target: string
  status: number
  message: string
}

export interface EdgeRequest {
  method: string
  /** Without the query. */
  path: string
  host: string | undefined
  origin: string | undefined
}

const isExempt = (path: string, prefixes: readonly string[]): boolean =>
  prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))

/** Single-sourced so the Node listener (drops the body unread) and the hono guard never disagree. */
export function edgeRejection(
  request: EdgeRequest,
  policy: HttpEdgePolicy,
  exemptPaths: readonly string[] = [],
): string | undefined {
  if (isExempt(request.path, exemptPaths)) return undefined
  return (
    hostRejection(request.host, policy) ?? originRejection(request.origin, request.method, policy)
  )
}

/** JSON-RPC-shaped, so MCP clients surface the reason verbatim. */
export function jsonRpcErrorBody(message: string): string {
  return JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null })
}

export function jsonRpcErrorResponse(status: number, message: string): Response {
  return new Response(jsonRpcErrorBody(message), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })
}

export interface EdgeGuardContext {
  req: { method: string; path: string; header(name: string): string | undefined }
}

export interface EdgeGuardHost {
  use(
    path: "*",
    handler: (ctx: EdgeGuardContext, next: () => Promise<void>) => Promise<Response | void>,
  ): unknown
}

export interface EdgeGuardOptions {
  /** Answered regardless of `Host`/`Origin`: probes and scrapers reach them by container IP. */
  exemptPaths?: readonly string[]
}

/** Covers every route registered AFTER it (hono runs in order); the app mounts `/mcp` last. */
export function installHttpEdgeGuard(
  server: EdgeGuardHost,
  policy: HttpEdgePolicy,
  { exemptPaths = [] }: EdgeGuardOptions = {},
): void {
  server.use("*", async (ctx, next) => {
    const { method, path } = ctx.req
    const rejection = edgeRejection(
      { method, path, host: ctx.req.header("host"), origin: ctx.req.header("origin") },
      policy,
      exemptPaths,
    )
    if (rejection) return jsonRpcErrorResponse(403, `Forbidden: ${rejection}`)
    await next()
  })
}
