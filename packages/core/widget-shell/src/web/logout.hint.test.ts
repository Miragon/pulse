import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ServerMetadata } from "@miragon/pulse-http/oauth"
import type { OAuthWebClient } from "../oauth-providers.js"
import { FAKE_OIDC_CLIENT, startFakeOidc, type FakeOidc } from "../testing/oidc/index.js"
import { ENDED_COOKIE, SESSION_COOKIE, SIGN_OUT_COOKIE, signOutCookie } from "./cookies.js"
import { endSessionRoute, logoutRoute } from "./logout.js"
import { createSealer } from "./seal.js"
import type { WebSession } from "./session.js"
import {
  bootWeb,
  Browser,
  FLAGS,
  HOUR,
  KEY,
  ORIGIN,
  RESOURCE,
  requestTo,
  sessionOf,
  signIn,
  SIGN_IN,
  webContext,
  webEnv,
} from "./sign-in.test-support.js"

/**
 * The sign-out's ID token hint: the session keeps the sign-in's ID token, the sign-out hands it the
 * provider's end of its session through the end-session route (the sign-out cookie carries it, so
 * no page reads it), and a sign-out without it goes to the provider only where the provider's kind
 * ends a session without one, else to the signed-out page that names the provider.
 */

let fake: FakeOidc

beforeEach(async () => {
  fake = await startFakeOidc({ audience: RESOURCE })
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fake.close()
})

const sealer = createSealer([KEY])
const CLEARED_SIGN_OUT = `${SIGN_OUT_COOKIE}=; Max-Age=0; ${FLAGS}`
const END_SESSION = "/app/auth/end-session"

/** The provider's end of its session, with the ID token `hint` where given. */
const providerEnd = (hint?: string) =>
  `${fake.issuer}/protocol/openid-connect/logout?${new URLSearchParams({
    ...(hint === undefined ? {} : { id_token_hint: hint }),
    client_id: FAKE_OIDC_CLIENT.id,
    post_logout_redirect_uri: `${ORIGIN}/app/signed-out`,
  }).toString()}`

const locationOf = async (response: Response) =>
  ((await response.json()) as { location: string }).location

/** A session's cookie sealed by hand, with the ID token hint where given. */
async function sessionCookie(idTokenHint?: string): Promise<string> {
  const tokens = { accessToken: "a", receivedAt: Date.now() }
  const session: WebSession = {
    id: "s",
    csrf: "c",
    name: "n",
    tokens,
    ...(idTokenHint === undefined ? {} : { idTokenHint }),
  }
  return `${SESSION_COOKIE}=${await sealer.seal(SESSION_COOKIE, session, Date.now() + HOUR)}`
}

/** The sign-out of the page's own origin, with the session `cookie` where given. */
const logoutRequest = (cookie?: string) =>
  requestTo(
    "/app/auth/logout",
    { origin: ORIGIN, "sec-fetch-site": "same-origin", "x-pulse-csrf": "c", cookie: cookie ?? "" },
    "POST",
  )

const metadataOf = async (): Promise<ServerMetadata> => {
  const found = await webContext(fake).ctx.metadata()
  if (found === undefined) throw new Error("the fake gave no metadata")
  return found
}

describe("the sign-out with the session's ID token hint", SIGN_IN, () => {
  it("hands the provider the hint through the end-session route, never in what a page reads", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    await signIn(browser, fake)
    const [idToken] = fake.issued.id
    const { body } = await sessionOf(browser)
    expect(Object.keys(body)).toEqual(["name", "csrf", "expiresAt"])
    const response = await browser.logout(String(body.csrf))
    const answer = await response.text()
    expect(JSON.parse(answer)).toEqual({ location: END_SESSION })
    const signOut = response.headers.getSetCookie().find((one) => one.startsWith(SIGN_OUT_COOKIE))
    expect(signOut).toMatch(
      new RegExp(`^${SIGN_OUT_COOKIE}=[A-Za-z0-9._-]+; Max-Age=120; ${FLAGS}$`),
    )
    for (const read of [answer, String(signOut)]) expect(read).not.toContain(idToken)
    const on = await browser.fetch(END_SESSION)
    expect(on.status).toBe(303)
    expect(on.headers.get("cache-control")).toBe("no-store")
    expect(on.headers.get("location")).toBe(providerEnd(idToken))
    expect(on.headers.getSetCookie()).toEqual([CLEARED_SIGN_OUT])
    expect([...browser.cookies.keys()]).toEqual([ENDED_COOKIE])
    const ended = await fetch(String(on.headers.get("location")), { redirect: "manual" })
    expect(ended.headers.get("location")).toBe(`${ORIGIN}/app/signed-out`)
    expect(fake.endedSessions).toEqual([
      expect.objectContaining({ clientId: FAKE_OIDC_CLIENT.id, idTokenHint: idToken }),
    ])
    // Once only: the cookie is gone, and the route sends the browser to the app.
    const again = await browser.fetch(END_SESSION)
    expect([again.status, again.headers.get("location")]).toEqual([303, "/app"])
    expect(again.headers.getSetCookie()).toEqual([])
  })

  it("sends the browser to the app where no sign-out cookie opens: none, expired, another cookie's, two", async () => {
    const route = endSessionRoute(webContext(fake).ctx)
    const now = Date.now()
    const [pair] = (await signOutCookie(sealer, "id.token", now)).split(";")
    expect(pair).not.toContain("id.token")
    const expired = (await signOutCookie(sealer, "id.token", now - 121_000)).split(";")[0]
    const ended = await sealer.seal(ENDED_COOKIE, { id: "s" }, now + HOUR)
    expect((await route(requestTo(END_SESSION, { cookie: pair }))).headers.get("location")).toBe(
      providerEnd("id.token"),
    )
    const none = await route(requestTo(END_SESSION))
    expect([none.status, none.headers.get("location")]).toEqual([303, "/app"])
    expect(none.headers.getSetCookie()).toEqual([])
    for (const cookie of [expired, `${SIGN_OUT_COOKIE}=${ended}`, `${pair}; ${pair}`]) {
      const refused = await route(requestTo(END_SESSION, { cookie }))
      expect([refused.status, refused.headers.get("location")], cookie).toEqual([303, "/app"])
      expect(refused.headers.getSetCookie()).toEqual([CLEARED_SIGN_OUT])
    }
  })

  it("says the provider's session may go on where the provider does not answer by then", async () => {
    const { ctx } = webContext(fake, { metadata: () => Promise.resolve(undefined) })
    const [cookie] = (await signOutCookie(sealer, "id.token")).split(";")
    const response = await endSessionRoute(ctx)(requestTo(END_SESSION, { cookie }))
    expect(response.headers.get("location")).toBe(
      "/app/signed-out?reason=signed_out_local&idp=keycloak",
    )
    expect(response.headers.getSetCookie()).toEqual([CLEARED_SIGN_OUT])
  })

  it("sets no sign-out cookie where the provider names no end of its session", async () => {
    const { endSessionEndpoint, ...withoutEnd } = await metadataOf()
    expect(endSessionEndpoint).toBeDefined()
    const { ctx } = webContext(fake, { metadata: () => Promise.resolve(withoutEnd) })
    const response = await logoutRoute(ctx)(logoutRequest(await sessionCookie("id.token")))
    expect(await locationOf(response)).toBe("/app/signed-out?reason=signed_out_local&idp=keycloak")
    // The session's three chunks cleared and the ended cookie, no sign-out cookie.
    const setCookies = response.headers.getSetCookie()
    expect(setCookies).toHaveLength(4)
    expect(setCookies[3]).toMatch(new RegExp(`^${ENDED_COOKIE}=`))
  })
})

/** The sign-out's kinds of provider: whether its end of the session takes none without a hint. */
const KINDS: readonly [string, Partial<OAuthWebClient>, string | undefined][] = [
  ["Keycloak", { provider: "keycloak", endsWithoutHint: true }, undefined],
  ["Entra ID", { provider: "entra", endsWithoutHint: true }, undefined],
  ["Auth0", { provider: "auth0" }, "/app/signed-out?reason=signed_out_local&idp=auth0"],
  ["WorkOS", { provider: "workos" }, "/app/signed-out?reason=signed_out_local&idp=workos"],
  ["the generic OpenID Connect provider", {}, "/app/signed-out?reason=signed_out_local"],
]

describe("a sign-out without the hint, by the provider's kind", SIGN_IN, () => {
  const routeOf = (kind: Partial<OAuthWebClient>) =>
    logoutRoute(webContext(fake, { client: { scopes: ["openid"], ...kind } }).ctx)

  it.each(KINDS)(
    "of a session sealed without one, as before the hint: %s",
    async (_kind, kind, local) => {
      const response = await routeOf(kind)(logoutRequest(await sessionCookie()))
      expect(response.status).toBe(200)
      expect(await locationOf(response)).toBe(local ?? providerEnd())
      expect(response.headers.getSetCookie()).toHaveLength(4)
    },
  )

  it.each(KINDS)("without a session: %s", async (_kind, kind, local) => {
    const response = await routeOf(kind)(logoutRequest())
    expect(response.status).toBe(200)
    expect(await locationOf(response)).toBe(local ?? providerEnd())
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it.each(KINDS)(
    "of a session with one goes to the provider all the same: %s",
    async (_k, kind) => {
      const response = await routeOf(kind)(logoutRequest(await sessionCookie("id.token")))
      expect(await locationOf(response)).toBe(END_SESSION)
    },
  )
})
