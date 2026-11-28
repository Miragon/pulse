/**
 * POST /app/auth/logout: ends the session. It changes something, so it takes only a request of
 * the app's own page (csrf.ts: Sec-Fetch-Site, Origin and the session's CSRF token). The session
 * ends on the server first: this replica records it as signed out until its seal expires
 * (ended.ts), so no copy of its cookie opens it here again, and the browser gets the ended cookie,
 * so no session cookie a call under way sets again opens it on any replica. The refresh token is
 * revoked where the provider offers revocation (RFC 7009; this replica revokes it no second time,
 * session.ts), a failure only logged, every chunk of the session cookie is cleared (a sign-in
 * under way in another tab keeps its login cookie), and the answer names where the browser goes
 * next: the provider's end of its session (OpenID Connect RP-Initiated Logout, with the client and
 * the signed-out page `<MCP_URL>/app/signed-out` to return to), else the signed-out page, which
 * then says the provider's session may go on (`signed_out_local`), naming the provider where the
 * server knows it. With the session's ID token, the hint, the browser goes there through GET
 * /app/auth/end-session, which hands the provider the hint from the sign-out cookie, so no page
 * ever reads the token; without one only where the provider ends a session without a hint, as its
 * documentation says (`endsWithoutHint`: Keycloak, Entra ID), else to the signed-out page. A page
 * whose session already ended (it expired, or ended in another tab) signs out all the same: from
 * the app's own page by its source alone, since no session holds a token, it ends nothing here and
 * names the same next place, without a hint.
 */
import { endSessionUrl, type ServerMetadata } from "@miragon/pulse-http/oauth"
import { WEB_PATHS, type WebSignOut } from "../protocol/web.js"
import { json, redirect, signedOutPage, type WebContext } from "./context.js"
import {
  clearedSession,
  clearedSignOut,
  endedCookie,
  parseCookies,
  signOutCookie,
  signOutHint,
} from "./cookies.js"
import { sourceRefusal } from "./csrf.js"
import { csrfRefused, pageSession, revokeRefreshToken } from "./session.js"

const ACTION = "Web sign-out"

/** The provider's end of its session at `endpoint`, with the ID token `hint` where there is one. */
const providerEnd = (ctx: WebContext, endpoint: string, hint?: string): string =>
  endSessionUrl(endpoint, {
    idTokenHint: hint,
    clientId: ctx.settings.clientId,
    postLogoutRedirectUri: `${ctx.settings.origin}${WEB_PATHS.signedOut}`,
  })

/** The signed-out page that says the provider's session may go on, naming it where it can. */
const localEnd = (ctx: WebContext): string => signedOutPage("signed_out_local", ctx.client.provider)

/** Where the browser goes after the sign-out, and the cookies that take it there. */
interface Next {
  readonly answer: WebSignOut
  readonly setCookies: readonly string[]
}

/**
 * Where the browser goes after the sign-out of a session with the ID token `hint` (none without
 * one): the signed-out page where the provider names no end of its session or does not answer;
 * with a hint the provider's end through the end-session route, the hint in the sign-out cookie;
 * without one the provider's end where it ends a session so, else the signed-out page.
 */
async function nextOf(
  ctx: WebContext,
  metadata: ServerMetadata | undefined,
  hint: string | undefined,
): Promise<Next> {
  const endpoint = metadata?.endSessionEndpoint
  if (endpoint === undefined) return { answer: { location: localEnd(ctx) }, setCookies: [] }
  if (hint !== undefined) {
    const cookie = await signOutCookie(ctx.sealer, hint, ctx.platform.now())
    return { answer: { location: WEB_PATHS.endSession }, setCookies: [cookie] }
  }
  const location = ctx.client.endsWithoutHint === true ? providerEnd(ctx, endpoint) : localEnd(ctx)
  return { answer: { location }, setCookies: [] }
}

/**
 * The sign-out of a page without a session (`refused`, the session's 401): only from the app's own
 * page by its source, its cookies cleared as the 401 clears them, on to where a sign-out without a
 * hint goes.
 */
async function withoutSession(
  ctx: WebContext,
  request: Request,
  refused: Response,
): Promise<Response> {
  const refusal = sourceRefusal(request.headers, ctx.settings.origin)
  if (refusal !== undefined) return csrfRefused(ctx, ACTION, refusal)
  const { answer } = await nextOf(ctx, await ctx.metadata(), undefined)
  return json(200, answer, refused.headers.getSetCookie())
}

export function logoutRoute(ctx: WebContext): (request: Request) => Promise<Response> {
  return async (request) => {
    const opened = await pageSession(ctx, request, ACTION)
    if (opened instanceof Response) {
      return opened.status === 401 ? withoutSession(ctx, request, opened) : opened
    }
    const { session, expiresAt } = opened
    const now = ctx.platform.now()
    ctx.ended.end(session.id, expiresAt, now)
    const ended = await endedCookie(ctx.sealer, session.id, expiresAt, now)
    const metadata = await ctx.metadata()
    await revokeRefreshToken(ctx, opened, metadata, ACTION)
    const { answer, setCookies } = await nextOf(ctx, metadata, session.idTokenHint)
    return json(200, answer, [...clearedSession(), ended, ...setCookies])
  }
}

/**
 * GET /app/auth/end-session: the sign-out's way on to the provider's end of its session with the
 * ended session's ID token as the hint, which the sign-out cookie holds for two minutes, so the
 * browser carries it there and no page reads it. The cookie is cleared either way. Without one that
 * opens nothing was signed out here (or too long ago), and the browser goes to `/app`, which shows
 * whatever session holds; where the provider does not answer now, to the signed-out page that says
 * its session may go on. It ends nothing at the server, so it needs no CSRF check.
 */
export function endSessionRoute(ctx: WebContext): (request: Request) => Promise<Response> {
  return async (request) => {
    const jar = parseCookies(request.headers.get("cookie"))
    const hint = await signOutHint(ctx.sealer, jar, ctx.platform.now())
    const cleared = clearedSignOut(jar)
    if (hint === undefined) return redirect(303, WEB_PATHS.app, cleared)
    const endpoint = (await ctx.metadata())?.endSessionEndpoint
    const location = endpoint === undefined ? localEnd(ctx) : providerEnd(ctx, endpoint, hint)
    return redirect(303, location, cleared)
  }
}
