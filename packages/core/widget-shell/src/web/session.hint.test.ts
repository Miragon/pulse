import { describe, expect, it, vi } from "vitest"
import { parseCookies, SESSION_CHUNK_BYTES, SESSION_COOKIE, sessionValue } from "./cookies.js"
import { createSealer } from "./seal.js"
import { fittedSession, hintOf, MAX_HINT_BYTES, type WebSession } from "./session.js"

/**
 * The ID token a session keeps as the sign-out's hint: where it is short enough and the session's
 * three chunks hold it, else the session goes without it, and a session sealed before the hint
 * reads as one without.
 */

const NOW = 1_800_000_000_000
const HOUR = 3_600_000
const sealer = createSealer([new Uint8Array(32).fill(7)])
const SESSION: WebSession = {
  id: "s",
  csrf: "c",
  name: "Alice Adams",
  tokens: { accessToken: "a", receivedAt: NOW },
}

/** How the callback seals a session, over an empty jar. */
const how = {
  seal: (value: WebSession) => sealer.seal(SESSION_COOKIE, value, NOW + HOUR),
  expiresAt: NOW + HOUR,
  jar: parseCookies(""),
  now: NOW,
}

/** The session the cookies `setCookies` set hold, opened again. */
async function openedOf(setCookies: readonly string[]): Promise<unknown> {
  const header = setCookies.map((setCookie) => setCookie.split(";")[0]).join("; ")
  const opened = await sealer.open(SESSION_COOKIE, String(sessionValue(parseCookies(header))), NOW)
  return opened.ok ? opened.value : opened
}

describe("hintOf", () => {
  it("keeps an ID token of up to MAX_HINT_BYTES, none longer and none where there is none", () => {
    expect(MAX_HINT_BYTES).toBe(2560)
    const longest = "x".repeat(MAX_HINT_BYTES)
    expect(hintOf(longest)).toEqual({ idTokenHint: longest })
    expect(hintOf(`${longest}x`)).toEqual({})
    expect(hintOf(undefined)).toEqual({})
  })
})

describe("fittedSession", () => {
  it("seals the hint in where the session's chunks hold it", async () => {
    const session = { ...SESSION, idTokenHint: "id.token" }
    const cookies = await fittedSession(session, how)
    if (!cookies.fits) throw new Error("the session did not fit")
    expect(await openedOf(cookies.setCookies)).toEqual(session)
  })

  it("seals the session without the hint where the chunks hold it only so", async () => {
    // An access token that fills nearly three chunks once sealed leaves no room for the hint.
    const tokens = { accessToken: "a".repeat(SESSION_CHUNK_BYTES * 2.1), receivedAt: NOW }
    const session = { ...SESSION, tokens, idTokenHint: "h".repeat(MAX_HINT_BYTES) }
    const cookies = await fittedSession(session, how)
    if (!cookies.fits) throw new Error("the session did not fit")
    const opened = (await openedOf(cookies.setCookies)) as WebSession
    expect(opened).toEqual({ ...SESSION, tokens })
    expect(Object.keys(opened)).not.toContain("idTokenHint")
  })

  it("says how many bytes a session needs that fits not even without the hint", async () => {
    const tokens = { accessToken: "a".repeat(SESSION_CHUNK_BYTES * 3), receivedAt: NOW }
    const seal = vi.fn(how.seal)
    const without = await fittedSession({ ...SESSION, tokens }, { ...how, seal })
    // A session without a hint is sealed once: there is nothing to go without.
    expect(seal).toHaveBeenCalledOnce()
    const withHint = await fittedSession({ ...SESSION, tokens, idTokenHint: "id.token" }, how)
    expect(without.fits).toBe(false)
    expect(withHint).toEqual(without)
  })

  it("reads a session sealed before the hint as one without it", async () => {
    const sealed = await sealer.seal(SESSION_COOKIE, SESSION, NOW + HOUR)
    const opened = await sealer.open(SESSION_COOKIE, sealed, NOW)
    expect(opened.ok && (opened.value as WebSession).idTokenHint).toBeUndefined()
  })
})
