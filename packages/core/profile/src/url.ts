/**
 * The URL rules of a profile, which the readers also apply to a URL from elsewhere (the CLI's
 * flags and environment): the REST root and the web app are http or https, without credentials,
 * a query or a fragment; a token endpoint, which a reader checks itself, takes a query but no
 * fragment. And Pulse's two meanings of this machine, both kept here: the loopback hosts a
 * credential may reach over plain http, and every host a connection may reach this machine
 * through, which a guard refuses where a remote party names it.
 */

import type { AuthType } from "./types.js"

/**
 * The global URL of every runtime the readers run in (Node.js, the VS Code extension host, a
 * browser). Declared here because the package compiles without DOM and Node types, so that
 * `process` or `document` stay compile errors.
 */
declare const URL: new (input: string) => {
  readonly protocol: string
  readonly username: string
  readonly password: string
  readonly hostname: string
}

/** What is wrong with a URL; each is a code of the verdict. */
export type UrlProblemCode =
  "url-invalid" | "url-credentials" | "url-not-http" | "url-query-or-fragment"

/** What is wrong with a token endpoint's URL: a query is its own, a fragment is not. */
export type TokenEndpointUrlProblemCode =
  "url-invalid" | "url-credentials" | "url-not-http" | "url-fragment"

/**
 * The loopback hosts as a URL's `hostname` spells them, Pulse's one loopback definition: what
 * may take a credential over plain http (the profile readers, the CLI's OAuth, the transport's
 * discovery through its caller, the MCP server's own sign-in), what is an engine on this machine
 * to the editors (writes, the LOCAL badge, no confirmation) and which hosts the server's edge
 * always admits. Only these three names: neither the rest of 127.0.0.0/8 nor a name under
 * `.localhost`, which the resolver may send elsewhere (Node resolves it, unlike a browser). They
 * grant trust, so they stay narrow; a guard that refuses what a remote party names on this
 * machine takes the wide reachesThisMachine instead.
 */
export const LOOPBACK_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "[::1]"]

/**
 * The addresses a connection reaches this machine through, as a URL's `hostname` spells them: all
 * of 127.0.0.0/8, the unspecified `0.0.0.0` and `[::]` (a connection to them ends here on Linux
 * and macOS), `[::1]`, and 127.0.0.0/8 mapped into IPv6 (`[::ffff:7f00:2]`).
 */
const THIS_MACHINE_ADDRESS =
  /^(?:127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1?\]|\[::ffff:7f[\da-f]{2}:[\da-f]{1,4}\])$/

function parsed(url: string) {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

/**
 * Why `url` (blanks around it ignored) is no usable REST root or web app address, or undefined.
 * Credentials are checked first: a URL that carries them is never repeated anywhere.
 */
export function urlProblem(url: string): UrlProblemCode | undefined {
  const trimmed = url.trim()
  const address = parsed(trimmed)
  if (address === undefined) return "url-invalid"
  if (address.username !== "" || address.password !== "") return "url-credentials"
  if (address.protocol !== "http:" && address.protocol !== "https:") return "url-not-http"
  return /[?#]/.test(trimmed) ? "url-query-or-fragment" : undefined
}

/**
 * Why `url` (blanks around it ignored) is no usable token endpoint of the client credentials
 * grant, or undefined: an http(s) URL without credentials (the client's ID and secret go into the
 * request, never into the URL) and without a fragment, which no request carries; a query it may
 * keep. The format checks only that a profile names one; each reader applies this rule, and
 * `credentialsInClearText` beside it.
 */
export function tokenEndpointUrlProblem(url: string): TokenEndpointUrlProblemCode | undefined {
  const problem = urlProblem(url)
  if (problem !== "url-query-or-fragment") return problem
  return url.includes("#") ? "url-fragment" : undefined
}

/**
 * `text` without the run of `chars` at its end. A loop from the end, not `replace(/[…]+$/)`: that
 * pattern retries at every position of a long run that something else follows, quadratic in the
 * length of a value the readers do not control.
 */
function withoutTrailing(text: string, chars: string): string {
  let end = text.length
  while (end > 0 && chars.includes(text.charAt(end - 1))) end -= 1
  return text.slice(0, end)
}

/** A REST root as a profile keeps it: trimmed, without trailing slashes. */
export function normalizeUrl(url: string): string {
  return withoutTrailing(url.trim(), "/")
}

/**
 * A web app address as a profile keeps it: trimmed, without trailing slashes and without the
 * trailing `#` or `#/` of a single-page app's start route, which a link appends its own route to.
 */
export function normalizeCockpitUrl(url: string): string {
  return withoutTrailing(url.trim(), "/#")
}

/** True for one of LOOPBACK_HOSTS, in any case. */
export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.includes(hostname.toLowerCase())
}

/**
 * True for a host a connection may reach this machine through, in any case and with or without
 * the root's trailing dot: `localhost` and every name under it (RFC 6761), and the addresses of
 * THIS_MACHINE_ADDRESS. Wider than isLoopbackHost and never a reason to trust plain http: it is
 * the guard that refuses what a remote party names on this machine, such as the endpoints and
 * the key set a remote issuer's discovery document names (@miragon/pulse-http's `MetadataNeeds`),
 * where a narrower set would let more through.
 */
export function reachesThisMachine(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "")
  return host === "localhost" || host.endsWith(".localhost") || THIS_MACHINE_ADDRESS.test(host)
}

/**
 * True when a profile of `authType` would send its credentials over plain http to a host beyond
 * the loopback interface (RFC 6750 §5.3 and RFC 7617 §4 ask for TLS). Each reader decides what
 * follows: a warning, or a refusal.
 */
export function credentialsInClearText(url: string, authType: AuthType): boolean {
  if (authType === "none") return false
  const address = parsed(url.trim())
  return address?.protocol === "http:" && !isLoopbackHost(address.hostname)
}
