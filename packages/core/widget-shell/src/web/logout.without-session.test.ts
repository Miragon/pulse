import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { FAKE_OIDC_CLIENT, startFakeOidc, type FakeOidc } from "../testing/oidc/index.js"
import { SESSION_COOKIE } from "./cookies.js"
import { logoutRoute } from "./logout.js"
import {
  bootWeb,
  Browser,
  FLAGS,
  loginCookiesOf,
  ORIGIN,
  RESOURCE,
  requestTo,
  sessionOf,
  signIn,
  SIGN_IN,
  startSignIn,
  webContext,
  webEnv,
} from "./sign-in.test-support.js"

/**
 * The sign-out of a page whose session already ended (it expired, or ended in another tab), of a
 * page whose session a sign-in in another tab replaced, and beside a sign-in under way in another
 * tab: the provider's session ends all the same, or the signed-out page says it did not.
 */

let fake: FakeOidc
let warned: MockInstance<(...data: unknown[]) => void>

beforeEach(async () => {
  fake = await startFakeOidc({ audience: RESOURCE })
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
  warned = vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fake.close()
})

const CLEARED = [
  `${SESSION_COOKIE}=; Max-Age=0; ${FLAGS}`,
  `${SESSION_COOKIE}.1=; Max-Age=0; ${FLAGS}`,
  `${SESSION_COOKIE}.2=; Max-Age=0; ${FLAGS}`,
]

/** The provider's end of the session as the answer names it, the client and the page back. */
const providerEnd = () =>
  `${fake.issuer}/protocol/openid-connect/logout?${new URLSearchParams({
    client_id: FAKE_OIDC_CLIENT.id,
    post_logout_redirect_uri: `${ORIGIN}/app/signed-out`,
  }).toString()}`

const locationOf = async (response: Response) =>
  ((await response.json()) as { location: string }).location

describe("POST /app/auth/logout without a session", SIGN_IN, () => {
  it("sends the browser to the provider's end of its session all the same, and sets no cookie", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    const response = await browser.logout("any")
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.getSetCookie()).toEqual([])
    const location = await locationOf(response)
    expect(location).toBe(providerEnd())
    // Followed, it ends the provider's session the browser still holds there.
    const ended = await fetch(location, { redirect: "manual" })
    expect(ended.headers.get("location")).toBe(`${ORIGIN}/app/signed-out`)
    expect(fake.endedSessions).toHaveLength(1)
    expect(fake.revoked).toEqual([])
  })

  it("clears a session cookie that no longer opens, on the way to the provider", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    browser.cookies.set(SESSION_COOKIE, "not.a.sealed.session")
    const response = await browser.logout("any")
    expect(response.status).toBe(200)
    expect(response.headers.getSetCookie()).toEqual(CLEARED)
    expect(await locationOf(response)).toBe(providerEnd())
  })

  it("goes to the provider for a session signed out before, in another tab", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    await signIn(browser, fake)
    const csrf = String((await sessionOf(browser)).body.csrf)
    const session = new Map(browser.cookies)
    expect((await browser.logout(csrf)).status).toBe(200)
    // A late answer set the session cookie again, beside the ended cookie of the sign-out.
    for (const [name, value] of session) browser.cookies.set(name, value)
    const again = await browser.logout(csrf)
    expect(again.status).toBe(200)
    expect(again.headers.getSetCookie()).toEqual(CLEARED)
    expect(await locationOf(again)).toBe(providerEnd())
  })

  it("says the provider's session holds where the provider offers no end of it, or does not answer", async () => {
    const found = await webContext(fake).ctx.metadata()
    if (found === undefined) throw new Error("the fake gave no metadata")
    const { endSessionEndpoint, ...withoutEnd } = found
    expect(endSessionEndpoint).toBeDefined()
    for (const metadata of [undefined, withoutEnd]) {
      const { ctx } = webContext(fake, { metadata: () => Promise.resolve(metadata) })
      const headers = { origin: ORIGIN, "sec-fetch-site": "same-origin" }
      const response = await logoutRoute(ctx)(requestTo("/app/auth/logout", headers, "POST"))
      expect(response.status).toBe(200)
      expect(await locationOf(response)).toBe(
        "/app/signed-out?reason=signed_out_local&idp=keycloak",
      )
    }
  })

  it.each([
    ["from another origin the edge admits", { origin: "http://127.0.0.1" }, "origin"],
    ["without an origin", { origin: "" }, "origin"],
    ["from another site", { "sec-fetch-site": "same-site" }, "cross-site"],
  ])(
    "refuses a request %s, which no session's token stands in for",
    async (_case, headers, why) => {
      const browser = new Browser(await bootWeb(webEnv(fake)))
      browser.cookies.set(SESSION_COOKIE, "not.a.sealed.session")
      const response = await browser.logout("any", headers)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({
        message: "Refused: the request did not come from the app's page.",
      })
      expect(response.headers.getSetCookie()).toEqual([])
      expect(warned).toHaveBeenCalledWith(`[web-test] Web sign-out refused: ${why}.`)
    },
  )
})

describe("POST /app/auth/logout beside another tab's sign-in", SIGN_IN, () => {
  it("refuses the token of a session another tab's sign-in replaced as session_changed, and signs out with the current one", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    await signIn(browser, fake)
    const earlier = String((await sessionOf(browser)).body.csrf)
    await signIn(browser, fake)
    const refused = await browser.logout(earlier)
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ code: "session_changed" })
    expect((await sessionOf(browser)).status).toBe(200)
    const current = String((await sessionOf(browser)).body.csrf)
    expect((await browser.logout(current)).status).toBe(200)
    expect((await sessionOf(browser)).status).toBe(401)
  })

  it("leaves a sign-in under way in another tab its login cookie, which its callback still opens", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    await signIn(browser, fake)
    const csrf = String((await sessionOf(browser)).body.csrf)
    const { authorization } = await startSignIn(browser, fake)
    const pending = loginCookiesOf(browser)
    expect(pending).toHaveLength(1)
    const response = await browser.logout(csrf)
    expect(response.headers.getSetCookie().join("\n")).not.toContain("__Host-pulse-login")
    expect(loginCookiesOf(browser)).toEqual(pending)
    const callback = await browser.fetch(await fake.signIn(authorization))
    expect(callback.headers.get("location")).toBe("/app")
    expect((await sessionOf(browser)).status).toBe(200)
  })
})
