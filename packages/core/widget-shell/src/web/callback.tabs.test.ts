import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { startFakeOidc, type FakeOidc } from "../testing/oidc/index.js"
import { MAX_LOGINS, SESSION_COOKIE } from "./cookies.js"
import {
  bootWeb,
  Browser,
  loginCookiesOf,
  RESOURCE,
  sessionOf,
  SIGN_IN,
  startSignIn,
  webEnv,
} from "./sign-in.test-support.js"

/**
 * Sign-ins in several tabs of one browser at once (a browser that restores its tabs, say): each
 * keeps a login cookie of its own, so each callback finds its sign-in, and a callback that fails
 * clears its own cookie alone.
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

describe("GET /app/auth/callback: sign-ins in several tabs", SIGN_IN, () => {
  it("lets two sign-ins under way side by side both finish, each back on its own page", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    const first = await startSignIn(browser, fake, "/app/boards/ops")
    const second = await startSignIn(browser, fake, "/app/engines/prod/jobs")
    expect(loginCookiesOf(browser)).toHaveLength(2)
    const one = await browser.fetch(await fake.signIn(first.authorization))
    expect(one.headers.get("location")).toBe("/app/boards/ops")
    expect(loginCookiesOf(browser)).toHaveLength(1)
    const two = await browser.fetch(await fake.signIn(second.authorization, "bob"))
    expect(two.headers.get("location")).toBe("/app/engines/prod/jobs")
    expect([...browser.cookies.keys()]).toEqual([SESSION_COOKIE])
    expect((await sessionOf(browser)).body.name).toBe("Bob Brown")
  })

  it("clears the login cookie of a callback that fails alone, so the other tab's sign-in still finishes", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    const declined = await startSignIn(browser, fake)
    const kept = await startSignIn(browser, fake, "/app/boards/ops")
    const back = await browser.fetch(await fake.decline(declined.authorization))
    expect(back.headers.get("location")).toBe("/app/signed-out?reason=denied")
    expect(back.headers.getSetCookie()).toHaveLength(1)
    expect(loginCookiesOf(browser)).toHaveLength(1)
    const callback = await browser.fetch(await fake.signIn(kept.authorization))
    expect(callback.headers.get("location")).toBe("/app/boards/ops")
    expect((await sessionOf(browser)).status).toBe(200)
  })

  it(`keeps the ${String(MAX_LOGINS)} latest sign-ins under way: the oldest's callback finds none`, async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    const started = []
    for (let tab = 0; tab <= MAX_LOGINS; tab += 1) {
      started.push(await startSignIn(browser, fake, `/app/boards/b${String(tab)}`))
      // A sign-in a millisecond later is a later one, whatever the clock's resolution.
      await new Promise((resolve) => setTimeout(resolve, 2))
    }
    expect(loginCookiesOf(browser)).toHaveLength(MAX_LOGINS)
    const [oldest, ...latest] = started
    const refused = await browser.fetch(await fake.signIn(oldest.authorization))
    expect(refused.headers.get("location")).toBe("/app/signed-out?reason=failed")
    for (const [index, { authorization }] of latest.entries()) {
      const callback = await browser.fetch(await fake.signIn(authorization))
      expect(callback.headers.get("location")).toBe(`/app/boards/b${String(index + 1)}`)
    }
    expect(loginCookiesOf(browser)).toEqual([])
  })

  it("refuses a callback whose state names no sign-in under way before it asks the provider, and clears no other's cookie", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    const { authorization } = await startSignIn(browser, fake)
    const held = loginCookiesOf(browser)
    for (const change of ["another", null]) {
      const back = new URL(await fake.signIn(authorization))
      if (change === null) back.searchParams.delete("state")
      else back.searchParams.set("state", change)
      const before = fake.requests.length
      const refused = await browser.fetch(back.href)
      expect(refused.headers.get("location")).toBe("/app/signed-out?reason=failed")
      expect(refused.headers.getSetCookie()).toEqual([])
      expect(fake.requests.slice(before)).toEqual([])
      expect(String(warned.mock.calls.at(-1)?.[0])).toContain(
        "the callback came without its login cookie",
      )
    }
    // The sign-in under way keeps its own login cookie, and its callback still signs in.
    expect(loginCookiesOf(browser)).toEqual(held)
    const callback = await browser.fetch(await fake.signIn(authorization))
    expect(callback.headers.get("location")).toBe("/app")
    expect([...browser.cookies.keys()]).toEqual([SESSION_COOKIE])
  })
})
