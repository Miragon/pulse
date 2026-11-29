/** What the OAuth files share: the claim helpers and the URL rules for issuers and resources. */
import { isLoopbackHost, reachesThisMachine } from "@miragon/pulse-profile"
import { OAuthError, OAuthErrorCode } from "@modelcontextprotocol/server"

/**
 * The profile format's two rules of this machine: isLoopbackHost, the one loopback definition
 * (`localhost`, `127.0.0.1` and `[::1]`, the hosts an issuer, an endpoint or the server's own
 * address may reach over plain http), and reachesThisMachine, the wider set of hosts that reach
 * this machine, where a remote issuer's discovery document may name no endpoint and no key set.
 */
export { isLoopbackHost, reachesThisMachine }

export type Claims = Record<string, unknown>

export const invalidToken = (message: string, cause?: unknown): OAuthError => {
  const error = new OAuthError(OAuthErrorCode.InvalidToken, message)
  if (cause !== undefined) (error as { cause?: unknown }).cause = cause
  return error
}

/**
 * The refusals of a token bound to another resource (RFC 8707): an `aud` or `resource` that does
 * not name this server, or none at all. The web sign-in tells them from the token's other
 * failures, since a missing audience mapper at the identity provider is their usual cause.
 */
const audienceRefusals = new WeakSet<object>()

/** The refusal of a token whose `aud` names none of the audiences this server takes. */
export const OTHER_AUDIENCE = "Token audience does not include the protected resource"

/** An `invalid_token` refusal of a token bound to another resource, or to none. */
export const audienceRefusal = (message: string): OAuthError => {
  const error = invalidToken(message)
  audienceRefusals.add(error)
  return error
}

/** Whether `error` is a refusal {@link audienceRefusal} made. */
export const isAudienceRefusal = (error: unknown): boolean =>
  typeof error === "object" && error !== null && audienceRefusals.has(error)

export const isRecord = (value: unknown): value is Claims =>
  value !== null && typeof value === "object" && !Array.isArray(value)

export function isLocalhost(url: URL): boolean {
  return isLoopbackHost(url.hostname)
}

export function isAllowedHttpUrl(url: URL): boolean {
  return (
    /^https?:$/.test(url.protocol) &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    (url.protocol !== "http:" || isLocalhost(url))
  )
}

export const trimPath = (url: URL): URL => {
  url.pathname = url.pathname === "/" ? "/" : url.pathname.replace(/\/+$/, "")
  return url
}

export const normalizedStrings = (value: unknown): string[] => {
  if (typeof value === "string") return value.split(/\s+/).filter(Boolean)
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : []
}

export const nonBlank = (claims: Claims, name: string): string | undefined => {
  const value = claims[name]
  return typeof value === "string" && value.trim().length > 0 ? value : undefined
}

/** The claim that names the caller unless a provider names others: the subject. */
export const DEFAULT_CALLER_CLAIMS: readonly string[] = ["sub"]

/** The caller claim a token holds: the first of `names` it carries, whatever its value. */
export const callerClaimOf = (claims: Claims, names: readonly string[]): string | undefined =>
  names.find((name) => Object.hasOwn(claims, name))

/** The caller the claims name by the provider's rule: its caller claim's value, when not blank. */
export function callerOf(claims: Claims, names: readonly string[]): string | undefined {
  const claim = callerClaimOf(claims, names)
  return claim === undefined ? undefined : nonBlank(claims, claim)
}
