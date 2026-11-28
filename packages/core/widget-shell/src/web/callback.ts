/**
 * GET /app/auth/callback: the identity provider sends the browser back with a code. Nothing is
 * asked of the provider before the request proves it is this browser's sign-in: the login cookie
 * its state names opens (a cookie per sign-in under way, so one in another tab keeps its own), the
 * state matches in constant time, and an `iss` names the provider (RFC 9207, the mix-up defense;
 * required once the provider's metadata says it sends one). Then the code is exchanged as a
 * confidential client (for the gate's resource, or the one the web client names in its place,
 * unless it names none, with its scopes where it names them at every grant), and the access token
 * must pass the gate in front of `/mcp` before it is kept, so a session never holds a token `/mcp`
 * would refuse: one bound to another resource, or to none, fails the sign-in as `audience`. Each
 * sign-in starts a new session, its id and CSRF secret new over whatever the browser carried, so a
 * planted session never survives it; the sign-in's own login cookie is cleared whatever came of it,
 * others only beyond what cookies.ts bounds, and the browser returns to the page it started from
 * (303). A token answer without a refresh token signs in all the same, and the log says that such a
 * session ends with its access token, unchecked at the provider. The session keeps the ID token as
 * the sign-out's hint where its cookies hold it, else goes without; a session larger than its
 * cookies hold even so fails, and the log names the access token's size and whether it carries a
 * `groups` or `wids` claim (Entra ID's ids of groups and directory roles), never their values. A
 * failure sends the browser to the signed-out page with its reason, and the log says why, never
 * with a code, a state or a token. Either way the browser keeps no login cookie beyond what
 * cookies.ts bounds beside the session it holds then.
 */
import {
  callbackResult,
  requestToken,
  type ExpectedCallback,
  type ServerMetadata,
  type TokenRecord,
} from "@miragon/pulse-http/oauth"
import { OAuthErrorCode, type AuthInfo, type OAuthError } from "@modelcontextprotocol/server"
import { decodeJwt } from "jose"
import { callerUserId } from "../caller.js"
import {
  callerOf as callerNamedBy,
  isAudienceRefusal,
  nonBlank,
  type Claims,
} from "../oauth-shared.js"
import type { SignedOutReason } from "../protocol/web.js"
import { callbackUri, passesBy, redirect, signedOutPage, type WebContext } from "./context.js"
import {
  clearedLogin,
  jarAfter,
  openLogin,
  parseCookies,
  SESSION_COOKIE,
  surplusLogins,
  type CookieJar,
  type PendingLogin,
} from "./cookies.js"
import { newCsrfSecret } from "./csrf.js"
import { fittedSession, hintOf, newSessionId, sessionTokensOf, type WebSession } from "./session.js"

const HOUR_MS = 3_600_000

/**
 * The claims a name is read from, in this order (Entra's and ADFS's `upn` and `unique_name` last);
 * the caller's id when none holds one. A name is shown, never an identity.
 */
const NAME_CLAIMS = ["name", "preferred_username", "email", "upn", "unique_name"] as const
const MAX_NAME = 100

/** Why a sign-in ended without a session: the signed-out page's reason, and the log's words. */
class SignInFailure {
  constructor(
    readonly reason: SignedOutReason,
    readonly why: string,
  ) {}
}

interface SignedIn {
  readonly returnTo: string
  readonly setCookies: readonly string[]
}

/** An error code as the log shows it: the characters of a code, at most 64. */
const codeText = (error: string): string => error.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 64)

/** The sign-in the callback's `state` names, as its login cookie holds it, or why there is none. */
async function pendingLogin(
  ctx: WebContext,
  jar: CookieJar,
  state: string | null,
): Promise<PendingLogin | SignInFailure> {
  const now = ctx.platform.now()
  const opened = state === null ? undefined : await openLogin(ctx.sealer, jar, state, now)
  if (opened === undefined) {
    return new SignInFailure("failed", "the callback came without its login cookie")
  }
  if (opened.ok) return opened.login
  const reason = opened.reason === "expired" ? "expired" : "failed"
  return new SignInFailure(reason, `the login cookie is ${opened.reason}`)
}

/** The callback's code, or why it brings none. */
function codeOf(query: URLSearchParams, expected: ExpectedCallback): string | SignInFailure {
  const result = callbackResult(query, expected)
  if ("code" in result) return result.code
  switch (result.problem) {
    case "state":
      return new SignInFailure("failed", "the callback carries another sign-in's state")
    case "iss":
      return new SignInFailure("failed", "the callback's iss does not name the identity provider")
    case "error": {
      const reason = result.error === "access_denied" ? "denied" : "failed"
      return new SignInFailure(reason, `the identity provider answered ${codeText(result.error)}`)
    }
    case "no-code":
      return new SignInFailure("failed", "the callback carries no code")
  }
}

async function tokensOf(
  ctx: WebContext,
  metadata: ServerMetadata,
  code: string,
  login: PendingLogin,
): Promise<TokenRecord | SignInFailure> {
  const { clientId, clientSecret } = ctx.settings
  const { scopes, resource, grantScopes } = ctx.client
  const endpoint = {
    url: metadata.tokenEndpoint,
    clientId,
    clientSecret,
    clientAuth: metadata.clientAuth,
  }
  try {
    return await requestToken(
      endpoint,
      {
        type: "authorization_code",
        code,
        redirectUri: callbackUri(ctx.settings),
        verifier: login.verifier,
        ...(resource === false ? {} : { resources: [resource ?? ctx.resource] }),
        ...(grantScopes === true ? { scopes } : {}),
      },
      ctx.platform,
    )
  } catch (error) {
    const reason = passesBy(error) ? "unavailable" : "failed"
    return new SignInFailure(
      reason,
      `the token endpoint gave no token (${(error as Error).message})`,
    )
  }
}

/** What the gate makes of the access token: the caller, or why `/mcp` would refuse it. */
async function callerOf(ctx: WebContext, accessToken: string): Promise<AuthInfo | SignInFailure> {
  try {
    return await ctx.verify(accessToken)
  } catch (error) {
    const why = `the gate refuses the access token (${(error as Error).message})`
    if (isAudienceRefusal(error)) return new SignInFailure("audience", why)
    const passing = (error as Partial<OAuthError>).code === OAuthErrorCode.TemporarilyUnavailable
    return new SignInFailure(passing ? "unavailable" : "failed", why)
  }
}

/** The claims of the ID token as the token endpoint sent it, for the name alone. */
function idClaimsOf(idToken: string | undefined): Claims {
  try {
    return decodeJwt(idToken ?? "")
  } catch {
    return {}
  }
}

/**
 * The name the page shows: the ID token's name (when it names the same caller by the provider's
 * caller claims) or the access token's, else its preferred user name, email or user principal
 * name, else the caller's id the gate mapped; without control characters, at most 100 characters.
 */
function nameOf(ctx: WebContext, caller: AuthInfo, idToken: string | undefined): string {
  const access = caller.extra?.payload as Claims
  const callerId = callerUserId({ auth: caller }) ?? ""
  const id = idClaimsOf(idToken)
  const sources = callerNamedBy(id, ctx.callerClaims) === callerId ? [id, access] : [access]
  const found = sources.flatMap((claims) => NAME_CLAIMS.map((name) => nonBlank(claims, name)))
  const name = found.find((value) => value !== undefined) ?? callerId
  return name.replace(/\p{Cc}/gu, "").slice(0, MAX_NAME)
}

/** The claims that grow an access token with an id per group or directory role (Entra ID's). */
const ID_LIST_CLAIMS = ["groups", "wids"]

/**
 * What the log may say of an access token too large for the session's cookies: its size, and which
 * claims of ids it carries, never their values.
 */
function tokenSize(accessToken: string, caller: AuthInfo): string {
  const claims = caller.extra?.payload as Claims
  const lists = ID_LIST_CLAIMS.filter((name) => Object.hasOwn(claims, name))
  const carried = lists.length === 0 ? "" : ` and carries a ${lists.join(" and a ")} claim`
  return `its access token holds ${accessToken.length} bytes${carried}`
}

/** A new session for the caller in the session cookie's chunks, its hint where they hold it. */
async function sessionOf(
  ctx: WebContext,
  tokens: TokenRecord,
  caller: AuthInfo,
  jar: CookieJar,
): Promise<readonly string[] | SignInFailure> {
  const now = ctx.platform.now()
  const expiresAt = now + ctx.settings.sessionHours * HOUR_MS
  const session: WebSession = {
    id: newSessionId(),
    csrf: newCsrfSecret(),
    name: nameOf(ctx, caller, tokens.idToken),
    tokens: sessionTokensOf(tokens),
    ...hintOf(tokens.idToken),
  }
  const seal = (value: WebSession) => ctx.sealer.seal(SESSION_COOKIE, value, expiresAt)
  const cookies = await fittedSession(session, { seal, expiresAt, jar, now })
  if (cookies.fits) return cookies.setCookies
  const size = tokenSize(tokens.accessToken, caller)
  return new SignInFailure(
    "failed",
    `the session needs ${cookies.bytes} bytes, more than its cookies hold (${size})`,
  )
}

async function signIn(
  ctx: WebContext,
  query: URLSearchParams,
  jar: CookieJar,
): Promise<SignedIn | SignInFailure> {
  const login = await pendingLogin(ctx, jar, query.get("state"))
  if (login instanceof SignInFailure) return login
  // Before any request to the provider: the state, and an iss that names another issuer.
  const early = codeOf(query, { state: login.state, issuer: ctx.issuer })
  if (early instanceof SignInFailure) return early
  const metadata = await ctx.metadata()
  if (metadata === undefined) {
    return new SignInFailure("unavailable", "the identity provider's metadata did not load")
  }
  const { issuer, issParameterRequired: issRequired } = metadata
  const code = codeOf(query, { state: login.state, issuer, issRequired })
  if (code instanceof SignInFailure) return code
  const tokens = await tokensOf(ctx, metadata, code, login)
  if (tokens instanceof SignInFailure) return tokens
  const caller = await callerOf(ctx, tokens.accessToken)
  if (caller instanceof SignInFailure) return caller
  const setCookies = await sessionOf(ctx, tokens, caller, jar)
  if (setCookies instanceof SignInFailure) return setCookies
  if (tokens.refreshToken === undefined) ctx.log(noRefreshToken(ctx))
  return { returnTo: login.returnTo, setCookies }
}

/** The log line of a sign-in whose provider gave no refresh token: what it costs, and the way out. */
const noRefreshToken = (ctx: WebContext): string =>
  "Web sign-in: the identity provider gave no refresh token, so the session ends when its access " +
  "token expires and is never checked at the provider. Allow refresh tokens (offline_access) for " +
  `client ${ctx.settings.clientId} at the provider.`

/**
 * The cookies the callback sets (`setCookies`) and the clearings of the login cookies the browser
 * that sent `jar` holds beyond the bound once it took them.
 */
async function boundedBy(
  ctx: WebContext,
  jar: CookieJar,
  setCookies: readonly string[],
): Promise<readonly string[]> {
  const surplus = await surplusLogins(ctx.sealer, jarAfter(jar, setCookies), ctx.platform.now())
  return [...setCookies, ...surplus]
}

export function callbackRoute(ctx: WebContext): (request: Request) => Promise<Response> {
  return async (request) => {
    const jar = parseCookies(request.headers.get("cookie"))
    const query = new URL(request.url).searchParams
    const outcome = await signIn(ctx, query, jar)
    const login = clearedLogin(jar, query.get("state"))
    if (outcome instanceof SignInFailure) {
      ctx.log(`Web sign-in failed (${outcome.reason}): ${outcome.why}.`)
      return redirect(303, signedOutPage(outcome.reason), await boundedBy(ctx, jar, login))
    }
    const setCookies = await boundedBy(ctx, jar, [...outcome.setCookies, ...login])
    return redirect(303, outcome.returnTo, setCookies)
  }
}
