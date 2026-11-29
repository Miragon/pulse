/**
 * Extra request headers of a profile: a name must be an HTTP token the client does not manage
 * itself, a value must be sendable by fetch (ISO-8859-1, no control characters but tab). And
 * which names carry a secret, which a shared file never stores and every reader masks.
 */

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
/** Control characters (line breaks, NUL, ESC, DEL, ...): not part of an HTTP field value. */
const HEADER_CONTROLS = /[^\P{Cc}\t]/u
/** fetch only sends ISO-8859-1 header values; anything above U+00FF throws before the request. */
const BEYOND_LATIN1 = /[\u{100}-\u{10ffff}]/u

/**
 * Connection management headers the HTTP client sets itself: undici refuses most of them (the
 * request would fail as if the engine were unreachable) and a wrong Content-Length breaks bodies.
 */
const CLIENT_HEADERS: ReadonlySet<string> = new Set([
  "connection",
  "content-length",
  "expect",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
])

/**
 * Parts of a header name that mark a credential (lower case), the one rule of a secret header:
 * the profile format refuses such a header in a file others share, the CLI masks its value in
 * what it prints and names it to the transport (`secretHeaders` of @miragon/pulse-http), which
 * masks it in every trace and every text from the server. The parts cover the credential headers
 * of HTTP (Authorization and Proxy-Authorization, RFC 9110; Cookie and Set-Cookie, RFC 6265) and
 * the key, token and session headers of the gateways in front of an engine: X-API-Key (AWS API
 * Gateway), Ocp-Apim-Subscription-Key (Azure API Management), X-Functions-Key (Azure Functions),
 * apikey (Kong), X-Goog-Api-Key (Google Cloud), X-Auth-Key (Cloudflare), Private-Token (GitLab),
 * X-Vault-Token (Vault), X-JWT-Assertion (WSO2), X-CSRF-Token, X-Session-Id, X-Client-Secret,
 * X-Password. A name that only looks like one (Idempotency-Key) is masked too: masking too much
 * shows less, masking too little shows a secret. The JSON Schema's secret header pattern is these
 * parts, each letter in either case (test/schema-secret-headers.test.ts).
 */
export const SECRET_NAME_PARTS: readonly string[] = [
  "auth",
  "cookie",
  "credential",
  "jwt",
  "key",
  "passwd",
  "password",
  "secret",
  "session",
  "token",
]

/** True for a header name a profile may set: an HTTP token, not a connection management header. */
export function isHeaderName(name: string): boolean {
  return HEADER_NAME.test(name) && !CLIENT_HEADERS.has(name.toLowerCase())
}

/** True for a value fetch can send: no control characters but tab, only ISO-8859-1. */
export function isHeaderValue(value: string): boolean {
  return !HEADER_CONTROLS.test(value) && !BEYOND_LATIN1.test(value)
}

/** True for a header whose name marks a credential (SECRET_NAME_PARTS), in any case. */
export function isSecretHeader(name: string): boolean {
  const lower = name.toLowerCase()
  return SECRET_NAME_PARTS.some((part) => lower.includes(part))
}
