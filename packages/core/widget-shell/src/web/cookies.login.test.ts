import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
  clearedLogin,
  LOGIN_SECONDS,
  loginCookieName,
  loginCookies,
  MAX_LOGINS,
  openLogin,
  parseCookies,
  SESSION_COOKIE,
  sessionValue,
} from "./cookies.js"
import { createSealer } from "./seal.js"

/**
 * The login cookies: one per sign-in under way, named for its state, so the sign-ins of several
 * tabs keep theirs side by side (at most MAX_LOGINS), and each callback opens and clears its own.
 */

const NOW = 1_800_000_000_000
const MINUTE = 60_000
const FLAGS = "Path=/; HttpOnly; Secure; SameSite=Lax"
const sealer = createSealer([new Uint8Array(32).fill(5)])
const LOGIN = { state: "state-1", verifier: "verifier-1", returnTo: "/app/boards/ops?x=1" }

/** The name and value of a `Set-Cookie` value. */
const pairOf = (setCookie: string): [string, string] => {
  const [pair] = setCookie.split(";")
  const at = pair.indexOf("=")
  return [pair.slice(0, at), pair.slice(at + 1)]
}

/** The jar a browser sends back that holds the cookies `setCookies` set. */
const jarOf = (...setCookies: readonly string[]) =>
  parseCookies(setCookies.map((setCookie) => setCookie.split(";")[0]).join("; "))

/** The login cookie of a sign-in with `state` started at `at`, as the login route sets it. */
const startedAt = async (state: string, at: number): Promise<string> => {
  const [cookie] = await loginCookies(sealer, { ...LOGIN, state }, new Map(), at)
  return cookie
}

const cleared = (state: string) => `${loginCookieName(state)}=; Max-Age=0; ${FLAGS}`

describe("a login cookie's name", () => {
  it("is the prefix and 22 characters of its state's SHA-256, never the state", () => {
    const digest = createHash("sha256").update("state-1").digest("base64url").slice(0, 22)
    expect(loginCookieName("state-1")).toBe(`__Host-pulse-login.${digest}`)
    expect(loginCookieName("state-1")).not.toContain("state-1")
    expect(loginCookieName("state-2")).not.toBe(loginCookieName("state-1"))
  })

  it("is a cookie name for any state a callback names", () => {
    for (const state of ["", "a=b; c", "\r\nSet-Cookie: x=1", "ä ö", "x".repeat(5000)]) {
      expect(loginCookieName(state)).toMatch(/^__Host-pulse-login\.[A-Za-z0-9_-]{22}$/)
    }
  })
})

describe("loginCookies", () => {
  it("holds the sign-in under way under its own name, sealed for ten minutes", async () => {
    expect(LOGIN_SECONDS).toBe(600)
    const setCookies = await loginCookies(sealer, LOGIN, new Map(), NOW)
    expect(setCookies).toEqual([
      expect.stringMatching(
        new RegExp(`^${loginCookieName("state-1")}=[A-Za-z0-9._-]+; Max-Age=600; ${FLAGS}$`),
      ),
    ])
    const [, sealed] = pairOf(setCookies[0])
    expect(sealed).not.toContain("verifier-1")
    const jar = parseCookies(`other=1; ${setCookies[0].split(";")[0]}`)
    expect(await openLogin(sealer, jar, "state-1", NOW + 599_999)).toEqual({
      ok: true,
      login: LOGIN,
    })
    expect(await openLogin(sealer, jar, "state-1", NOW + 600_000)).toEqual({
      ok: false,
      reason: "expired",
    })
  })

  it("keeps only the sign-in's state, verifier and target, and reads the clock when no time is given", async () => {
    const extra = { ...LOGIN, extra: "dropped" } as typeof LOGIN
    const [cookie] = await loginCookies(sealer, extra, new Map())
    expect(await openLogin(sealer, jarOf(cookie), "state-1")).toEqual({ ok: true, login: LOGIN })
  })

  it("leaves the sign-ins under way in other tabs beside the new one", async () => {
    const others = [await startedAt("tab-1", NOW - MINUTE), await startedAt("tab-2", NOW)]
    const setCookies = await loginCookies(sealer, LOGIN, jarOf(...others), NOW)
    expect(setCookies.map((setCookie) => pairOf(setCookie)[0])).toEqual([
      loginCookieName("state-1"),
    ])
    const jar = jarOf(...others, ...setCookies)
    for (const state of ["tab-1", "tab-2", "state-1"]) {
      expect(await openLogin(sealer, jar, state, NOW), state).toMatchObject({ ok: true })
    }
  })

  it(`keeps at most ${String(MAX_LOGINS)}, the new one and the latest others: the oldest go`, async () => {
    expect(MAX_LOGINS).toBe(4)
    // Five sign-ins under way, started a minute apart, the oldest in the middle of the header.
    const minutes = [3, 5, 1, 4, 2]
    const held = await Promise.all(
      minutes.map((ago) => startedAt(`tab-${ago}`, NOW - ago * MINUTE)),
    )
    const setCookies = await loginCookies(sealer, LOGIN, jarOf(...held), NOW)
    expect(setCookies.slice(1)).toEqual([cleared("tab-5"), cleared("tab-4")])
    expect(await loginCookies(sealer, LOGIN, jarOf(...held.slice(0, 3)), NOW)).toHaveLength(1)
    const [, ...past] = await loginCookies(sealer, LOGIN, jarOf(...held.slice(0, 4)), NOW)
    expect(past).toEqual([cleared("tab-5")])
  })

  it("clears a login cookie that no longer opens: expired, sealed by another key or for another name, or sent twice", async () => {
    const other = createSealer([new Uint8Array(32).fill(9)])
    const [foreign] = await loginCookies(other, { ...LOGIN, state: "foreign" }, new Map(), NOW)
    const expired = await startedAt("expired", NOW - 11 * MINUTE)
    const [, moved] = pairOf(await startedAt("moved", NOW))
    const [, twice] = pairOf(await startedAt("twice", NOW))
    const kept = await startedAt("kept", NOW)
    const jar = parseCookies(
      [
        foreign.split(";")[0],
        expired.split(";")[0],
        `${loginCookieName("elsewhere")}=${moved}`,
        `${loginCookieName("twice")}=${twice}`,
        `${loginCookieName("twice")}=${twice}`,
        kept.split(";")[0],
      ].join("; "),
    )
    const [, ...dropped] = await loginCookies(sealer, LOGIN, jar, NOW)
    expect(dropped).toEqual([
      cleared("foreign"),
      cleared("expired"),
      cleared("elsewhere"),
      cleared("twice"),
    ])
  })

  it("never clears the cookie it sets, whatever the browser held under its name", async () => {
    const jar = parseCookies(`${loginCookieName("state-1")}=not.a.sealed.login`)
    const setCookies = await loginCookies(sealer, LOGIN, jar, NOW)
    expect(setCookies).toHaveLength(1)
    expect(setCookies[0]).toMatch(/; Max-Age=600; /)
  })

  it("counts no other cookie: the session's, the unkeyed login cookie of an earlier release", async () => {
    const [, sealed] = pairOf(await startedAt("old", NOW))
    const jar = parseCookies(
      `__Host-pulse-login=${sealed}; __Host-pulse-loginx=1; ${SESSION_COOKIE}=s; other=2`,
    )
    expect(await loginCookies(sealer, LOGIN, jar, NOW)).toHaveLength(1)
  })
})

describe("openLogin", () => {
  it("opens the cookie its state names alone, and nothing for a state the request has none of, or two", async () => {
    const one = await startedAt("one", NOW)
    const [, sealed] = pairOf(one)
    expect(await openLogin(sealer, jarOf(one), "two", NOW)).toBeUndefined()
    expect(await openLogin(sealer, parseCookies("other=1"), "one", NOW)).toBeUndefined()
    const name = loginCookieName("one")
    const twice = parseCookies(`${name}=${sealed}; ${name}=${sealed}`)
    expect(await openLogin(sealer, twice, "one", NOW)).toBeUndefined()
  })

  it("refuses a login cookie under another sign-in's name, under the session's, and a session under a login's", async () => {
    const [, sealed] = pairOf(await startedAt("one", NOW))
    const moved = parseCookies(`${loginCookieName("two")}=${sealed}`)
    expect(await openLogin(sealer, moved, "two", NOW)).toEqual({ ok: false, reason: "invalid" })
    const asSession = parseCookies(`${SESSION_COOKIE}=${sealed}`)
    expect(await sealer.open(SESSION_COOKIE, String(sessionValue(asSession)), NOW)).toEqual({
      ok: false,
      reason: "invalid",
    })
    const session = await sealer.seal(SESSION_COOKIE, LOGIN, NOW + MINUTE)
    const asLogin = parseCookies(`${loginCookieName("state-1")}=${session}`)
    expect(await openLogin(sealer, asLogin, "state-1", NOW)).toEqual({
      ok: false,
      reason: "invalid",
    })
  })
})

describe("clearedLogin", () => {
  it("clears the login cookie of the callback's state where the request carries it, no other", async () => {
    const jar = jarOf(await startedAt("one", NOW), await startedAt("two", NOW))
    expect(clearedLogin(jar, "one")).toEqual([cleared("one")])
    expect(clearedLogin(jar, "three")).toEqual([])
    expect(clearedLogin(jar, null)).toEqual([])
    expect(clearedLogin(new Map(), "one")).toEqual([])
  })
})
