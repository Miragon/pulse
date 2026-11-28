import { describe, expect, it } from "vitest"
import {
  COOKIE_BYTES,
  ENDED_COOKIE,
  jarAfter,
  LOGIN_COOKIE,
  loginCookieName,
  loginCookies,
  MAX_LOGINS,
  parseCookies,
  SESSION_CHUNK_BYTES,
  SESSION_COOKIE,
  surplusLogins,
  type CookieJar,
} from "./cookies.js"
import { createSealer } from "./seal.js"

/**
 * The login cookies' bound in bytes beside the count: a browser keeps the newest login cookies only
 * while they and its other cookies (the session's chunks above all) stay within COOKIE_BYTES, so
 * its requests stay under the 16 KiB of headers Node accepts, at the login route and at the
 * callback beside the session it sets.
 */

const NOW = 1_800_000_000_000
const MINUTE = 60_000
const FLAGS = "Path=/; HttpOnly; Secure; SameSite=Lax"
const sealer = createSealer([new Uint8Array(32).fill(5)])
/** A return target as long as the return path's rule lets through. */
const LONG = `/app/boards/${"x".repeat(1012)}`

/** The `Cookie` header a browser sends with the cookies of `jar`. */
const headerOf = (jar: CookieJar): string =>
  [...jar].flatMap(([name, values]) => values.map((value) => `${name}=${value}`)).join("; ")

/** The login cookies of `jar`, by name. */
const loginsOf = (jar: CookieJar): string[] =>
  [...jar.keys()].filter((name) => name.startsWith(`${LOGIN_COOKIE}.`))

/** A session of `chunks` full chunks and the ended cookie, as a browser that signed in holds them. */
const sessionJar = (chunks: number): CookieJar =>
  parseCookies(
    [
      ...[SESSION_COOKIE, `${SESSION_COOKIE}.1`, `${SESSION_COOKIE}.2`]
        .slice(0, chunks)
        .map((name) => `${name}=${"s".repeat(SESSION_CHUNK_BYTES)}`),
      `${ENDED_COOKIE}=${"e".repeat(230)}`,
    ].join("; "),
  )

/** The jar after sign-ins with `states` started a minute apart, each at the login route. */
async function signInsFrom(
  jar: CookieJar,
  states: readonly string[],
  returnTo = LONG,
): Promise<CookieJar> {
  let held = jar
  for (const [index, state] of states.entries()) {
    const login = { state, verifier: `verifier-${state}`, returnTo }
    held = jarAfter(held, await loginCookies(sealer, login, held, NOW + index * MINUTE))
  }
  return held
}

const cleared = (state: string) => `${loginCookieName(state)}=; Max-Age=0; ${FLAGS}`

describe("the login cookies' bytes", () => {
  it("leave the other headers 2 KiB of the 16 KiB Node accepts", () => {
    expect(COOKIE_BYTES).toBe(16_384 - 2048)
  })

  it("beside a session of three chunks keep the newest only while the cookies stay within the bound", async () => {
    const states = ["tab-1", "tab-2", "tab-3", "tab-4"]
    const jar = await signInsFrom(sessionJar(3), states)
    // Each new sign-in kept its own; the session left room for one long login cookie besides.
    expect(loginsOf(jar)).toEqual([loginCookieName("tab-4")])
    expect(headerOf(jar).length).toBeLessThanOrEqual(COOKIE_BYTES)
  })

  it("beside a session of one chunk keep four short ones, as the count bounds them", async () => {
    const states = ["tab-1", "tab-2", "tab-3", "tab-4", "tab-5"]
    const jar = await signInsFrom(sessionJar(1), states, "/app/boards/ops")
    expect(loginsOf(jar)).toHaveLength(MAX_LOGINS)
    expect(loginsOf(jar)).not.toContain(loginCookieName("tab-1"))
  })

  it("count each cookie as the header carries it, its name, `=`, its value and `; `", async () => {
    const pairOf = (setCookie: string) => setCookie.split(";")[0]
    const login = { state: "new", verifier: "v", returnTo: "/app" }
    const own = pairOf((await loginCookies(sealer, login, new Map(), NOW))[0])
    const held = await signInsFrom(new Map(), ["old"])
    const old = `${loginCookieName("old")}=${String(held.get(loginCookieName("old"))?.[0])}`
    // The other cookie fills the bound exactly beside the two login cookies, then by one byte more.
    const exact = COOKIE_BYTES - (own.length + 2) - (old.length + 2) - "o=".length - 2
    for (const [value, kept] of [
      [exact, true],
      [exact + 1, false],
    ] as const) {
      const jar = new Map([...held, ["o", ["x".repeat(value)]]])
      const setCookies = await loginCookies(sealer, login, jar, NOW + MINUTE)
      expect(setCookies.slice(1), String(value)).toEqual(kept ? [] : [cleared("old")])
    }
  })

  it("keep the new one where the other cookies leave it no room, and clear the rest", async () => {
    const held = await signInsFrom(new Map(), ["tab-1"])
    const crowded = new Map([...held, ["other", ["o".repeat(COOKIE_BYTES)]]])
    const login = { state: "tab-2", verifier: "v", returnTo: "/app" }
    const setCookies = await loginCookies(sealer, login, crowded, NOW + MINUTE)
    expect(setCookies.slice(1)).toEqual([cleared("tab-1")])
    expect(setCookies[0]).toMatch(new RegExp(`^${loginCookieName("tab-2")}=`))
  })
})

describe("surplusLogins", () => {
  it("clears what a new session of three chunks leaves no room for at the callback, the oldest first", async () => {
    const jar = await signInsFrom(sessionJar(1), ["tab-1", "tab-2", "tab-3"])
    expect(loginsOf(jar)).toHaveLength(3)
    // The callback of tab-3 sets a session of three chunks and clears its own login cookie.
    const session = [SESSION_COOKIE, `${SESSION_COOKIE}.1`, `${SESSION_COOKIE}.2`].map(
      (name) => `${name}=${"n".repeat(SESSION_CHUNK_BYTES)}; Max-Age=28800; ${FLAGS}`,
    )
    const after = jarAfter(jar, [...session, cleared("tab-3")])
    const surplus = await surplusLogins(sealer, after, NOW + 3 * MINUTE)
    expect(surplus).toEqual([cleared("tab-1")])
    expect(headerOf(jarAfter(after, surplus)).length).toBeLessThanOrEqual(COOKIE_BYTES)
  })

  it("clears beyond four what sign-ins started at once left, each over the same jar", async () => {
    const states = ["a", "b", "c", "d", "e", "f"]
    const started = await Promise.all(
      states.map((state, index) =>
        loginCookies(sealer, { state, verifier: "v", returnTo: "/app" }, new Map(), NOW + index),
      ),
    )
    const burst = jarAfter(new Map(), started.flat())
    expect(loginsOf(burst)).toHaveLength(6)
    expect(await surplusLogins(sealer, burst, NOW + 10)).toEqual([cleared("a"), cleared("b")])
  })

  it("clears nothing within the bounds, and reads the clock when no time is given", async () => {
    const login = { state: "now", verifier: "v", returnTo: "/app" }
    const jar = jarAfter(new Map(), await loginCookies(sealer, login, new Map()))
    expect(await surplusLogins(sealer, jar)).toEqual([])
  })
})

describe("jarAfter", () => {
  it("sets what an answer sets, drops what it clears and keeps the rest", () => {
    const jar = parseCookies("a=1; b=2; c=3")
    const after = jarAfter(jar, [
      `a=; Max-Age=0; ${FLAGS}`,
      `b=20; Max-Age=600; ${FLAGS}`,
      `d=4; Max-Age=1; ${FLAGS}`,
    ])
    expect([...after]).toEqual([
      ["b", ["20"]],
      ["c", ["3"]],
      ["d", ["4"]],
    ])
    expect([...jar.keys()]).toEqual(["a", "b", "c"])
  })
})
