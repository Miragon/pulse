/**
 * The web app's session as its cookie carries it, sealed for the session cookie (seal.ts) in its
 * chunks (cookies.ts): the sign-in's tokens, the name the page shows, the session's own id and its
 * CSRF secret, until the absolute expiry of the sign-in, and the ID token as the sign-out's hint
 * where the chunks hold it (a session sealed before it kept one reads as one without). The ID token
 * goes to no page and to no tool: only the sign-out hands it the provider. Nothing of it is
 * kept on the server, so every replica built with the same keys serves it; a replica keeps only the
 * ids of the sessions signed out there (ended.ts), and the browser that signed out the id of its
 * own (the ended cookie), so a cookie of a signed-out session opens no session again. Such a cookie
 * may hold a refresh token the sign-out never saw (a call under way on another replica renewed the
 * tokens after it): the replica that refuses it revokes that token, once, behind its answer.
 */
import { createHash, randomBytes } from "node:crypto"
import { revokeToken, type ServerMetadata, type TokenRecord } from "@miragon/pulse-http/oauth"
import { WEB_CODES, type WebRefusal } from "../protocol/web.js"
import { json, SIGNED_OUT, type WebContext } from "./context.js"
import {
  clearedSession,
  endedId,
  parseCookies,
  SESSION_COOKIE,
  sessionCookies,
  sessionValue,
  type CookieJar,
  type SessionCookies,
} from "./cookies.js"
import { csrfRefusal, type CsrfRefusal } from "./csrf.js"
import type { Opened } from "./seal.js"

/** The tokens a session keeps: what renewing them takes, never the scope (the ID token: its hint). */
export type SessionTokens = Pick<
  TokenRecord,
  "accessToken" | "receivedAt" | "expiresAt" | "refreshToken" | "refreshExpiresAt"
>

export interface WebSession {
  /** New with every sign-in, so a session planted before it never survives it. */
  readonly id: string
  /** The secret a page's request that changes something carries (csrf.ts), new with every sign-in. */
  readonly csrf: string
  /** Who signed in, as the page shows it. */
  readonly name: string
  readonly tokens: SessionTokens
  /**
   * The sign-in's ID token, which the sign-out hands the provider's end of its session as its hint
   * (`id_token_hint`); none where the provider gave none, it is longer than
   * {@link MAX_HINT_BYTES} or the session's chunks had no room for it.
   */
  readonly idTokenHint?: string
}

/**
 * The longest ID token a session keeps as the sign-out's hint, in bytes: the sign-out cookie that
 * carries it on to the provider then fits one cookie (cookies.ts).
 */
export const MAX_HINT_BYTES = 2_560

/** The ID token a session keeps as the sign-out's hint, where there is one no longer than the bound. */
export const hintOf = (idToken: string | undefined): Pick<WebSession, "idTokenHint"> =>
  idToken !== undefined && idToken.length <= MAX_HINT_BYTES ? { idTokenHint: idToken } : {}

/** How a session is sealed into its cookies: its seal, its expiry, the browser's jar, the clock. */
export interface SessionSeal {
  readonly seal: (session: WebSession) => Promise<string>
  readonly expiresAt: number
  readonly jar: CookieJar
  readonly now: number
}

/**
 * The cookies of `session`: with its ID token hint where its three chunks hold it, else without it
 * (its sign-out then goes on without the hint), else why it fits none.
 */
export async function fittedSession(
  session: WebSession,
  { seal, expiresAt, jar, now }: SessionSeal,
): Promise<SessionCookies> {
  const cookies = sessionCookies(await seal(session), expiresAt, jar, now)
  if (cookies.fits || session.idTokenHint === undefined) return cookies
  // A value left undefined is no member of the sealed JSON: the session keeps no hint at all.
  return sessionCookies(await seal({ ...session, idTokenHint: undefined }), expiresAt, jar, now)
}

/** A new session's id: 16 random bytes in base64url. */
export const newSessionId = (): string => randomBytes(16).toString("base64url")

/** The tokens of a token answer a session keeps. */
export function sessionTokensOf(record: TokenRecord): SessionTokens {
  const { accessToken, receivedAt, expiresAt, refreshToken, refreshExpiresAt } = record
  return { accessToken, receivedAt, expiresAt, refreshToken, refreshExpiresAt }
}

/** A session that opened, with the expiry it was sealed with. */
export interface OpenedSession extends Opened {
  readonly session: WebSession
}

/**
 * A session's end as a route answers it: 401 `signed_out`, its cookies cleared unless `clears` is
 * false, and a log line that says why.
 */
export function sessionEnded(ctx: WebContext, why: string, clears = true): Response {
  ctx.log(`Web session ended: ${why}.`)
  return json(401, SIGNED_OUT, clears ? clearedSession() : [])
}

/** A refresh token as this replica's record of its revocations keeps it: its SHA-256, never itself. */
const digestOf = (token: string): string => createHash("sha256").update(token).digest("base64url")

/** The log line of a refresh token `action` did not revoke, and why. */
const notRevoked = (ctx: WebContext, action: string, error: unknown): void =>
  ctx.log(`${action}: the refresh token was not revoked (${(error as Error).message}).`)

/**
 * Revokes the refresh token the session `opened` holds at the provider (RFC 7009), where
 * `metadata` offers revocation, once per token at this replica while the session would last: a
 * token it revoked, or began to, goes out no more. A failure is only logged, as `action`'s.
 */
export async function revokeRefreshToken(
  ctx: WebContext,
  opened: OpenedSession,
  metadata: ServerMetadata | undefined,
  action: string,
): Promise<void> {
  const token = opened.session.tokens.refreshToken
  if (metadata?.revocationEndpoint === undefined || token === undefined) return
  if (!ctx.ended.revokes(digestOf(token), opened.expiresAt, ctx.platform.now())) return
  const { clientId, clientSecret } = ctx.settings
  const { revocationEndpoint: url, clientAuth } = metadata
  try {
    await revokeToken(
      { url, clientId, clientSecret, clientAuth },
      { value: token, hint: "refresh_token" },
      ctx.platform,
    )
  } catch (error) {
    notRevoked(ctx, action, error)
  }
}

/**
 * The refresh token of a session refused as signed out, revoked behind the answer, which never
 * waits for it: a token a call renewed on another replica after the sign-out renews nowhere once
 * the browser that signed out comes back, nor does a copy of its cookie. Whatever fails on the way,
 * the metadata's read included, is only logged: a rejection left unhandled would end the process.
 */
function revokeBehind(ctx: WebContext, opened: OpenedSession): void {
  const action = "Web session refused"
  void ctx
    .metadata()
    .then((metadata) => revokeRefreshToken(ctx, opened, metadata, action))
    .catch((error: unknown) => notRevoked(ctx, action, error))
}

/** Whether the session `id` was signed out: at this replica, or in the browser that sent `jar`. */
async function signedOutBefore(
  ctx: WebContext,
  id: string,
  jar: CookieJar,
  now: number,
): Promise<boolean> {
  return ctx.ended.has(id, now) || (await endedId(ctx.sealer, jar, now)) === id
}

/**
 * The request's session, or the 401 a route answers without one: `signed_out`, and the session's
 * cookies cleared when the browser sent one that no longer opens (expired, or sealed with a key
 * this server has dropped) or whose session was signed out (at this replica, or as the request's
 * ended cookie names it), whose refresh token is then revoked behind the answer. A request that
 * sent none gets no cookie back.
 */
export async function requestSession(
  ctx: WebContext,
  request: Request,
): Promise<OpenedSession | Response> {
  const jar = parseCookies(request.headers.get("cookie"))
  const sealed = sessionValue(jar)
  if (sealed === undefined) return json(401, SIGNED_OUT)
  const now = ctx.platform.now()
  const opened = await ctx.sealer.open(SESSION_COOKIE, sealed, now)
  if (!opened.ok) return json(401, SIGNED_OUT, clearedSession())
  // Only the callback seals a value for the session cookie's name, so an opened one is a session.
  const found: OpenedSession = { ...opened, session: opened.value as WebSession }
  if (!(await signedOutBefore(ctx, found.session.id, jar, now))) return found
  ctx.log("Web session refused: it was signed out.")
  revokeBehind(ctx, found)
  return json(401, SIGNED_OUT, clearedSession())
}

const CROSS_SITE: WebRefusal = { message: "Refused: the request did not come from the app's page." }

const SESSION_CHANGED: WebRefusal = {
  code: WEB_CODES.sessionChanged,
  message:
    "Refused: the page's CSRF token is an earlier session's, since a sign-in in another tab replaced it. Read the session again.",
}

/**
 * The 403 of a request that fails the CSRF check, with a log line that names the `action` and why,
 * never the token: `session_changed` for a token of another session from the app's own page (a
 * sign-in in another tab replaced the session it read), so the page reads the session again; for
 * anything else, that the request did not come from the app's page.
 */
export function csrfRefused(ctx: WebContext, action: string, refusal: CsrfRefusal): Response {
  ctx.log(`${action} refused: ${refusal}.`)
  return json(403, refusal === "wrong-token" ? SESSION_CHANGED : CROSS_SITE)
}

/**
 * The session of a request that changes something, which only the app's own page may send: the
 * session opens (else 401, as {@link requestSession}), and the request passes the CSRF check
 * (csrf.ts), else 403 ({@link csrfRefused}).
 */
export async function pageSession(
  ctx: WebContext,
  request: Request,
  action: string,
): Promise<OpenedSession | Response> {
  const opened = await requestSession(ctx, request)
  if (opened instanceof Response) return opened
  const secret = opened.session.csrf
  const refusal = csrfRefusal(request.headers, { secret, origin: ctx.settings.origin })
  return refusal === undefined ? opened : csrfRefused(ctx, action, refusal)
}
