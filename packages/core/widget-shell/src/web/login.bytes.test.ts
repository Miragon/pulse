import http from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { startFakeOidc, type FakeOidc } from "../testing/oidc/index.js"
import { COOKIE_BYTES, MAX_LOGINS, SESSION_CHUNK_BYTES, SESSION_COOKIE } from "./cookies.js"
import {
  bootWeb,
  Browser,
  loginCookiesOf,
  RESOURCE,
  SIGN_IN,
  startSignIn,
  webEnv,
} from "./sign-in.test-support.js"

/**
 * The login cookies of a browser bounded in bytes beside its session, at the routes: a browser
 * that holds a session of three chunks and starts sign-ins in several tabs with long addresses
 * still sends a request Node takes, and sign-ins started at once leave no more than the browser
 * keeps once one of them comes back.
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

/** A return target as long as the return path's rule lets through. */
const LONG = `/app/boards/${"x".repeat(1012)}`

/** The headers a browser sends beside its cookies: about 1.5 KB, as a browser and a proxy add. */
const BESIDE = {
  "user-agent": "u".repeat(700),
  accept: "a".repeat(400),
  "x-forwarded": "f".repeat(400),
}

/** The status a listener with Node's own header limit answers a request with the `cookie`. */
async function statusAt(cookie: string): Promise<number> {
  const server = http.createServer((_request, response) => response.end())
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  try {
    const { port } = server.address() as AddressInfo
    const headers = { ...BESIDE, cookie }
    return (await fetch(`http://127.0.0.1:${String(port)}/app`, { headers })).status
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

describe("GET /app/auth/login beside a large session", SIGN_IN, () => {
  it("keeps the browser's cookies within the bound, so Node takes its requests", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    for (const name of [SESSION_COOKIE, `${SESSION_COOKIE}.1`, `${SESSION_COOKIE}.2`]) {
      browser.cookies.set(name, "s".repeat(SESSION_CHUNK_BYTES))
    }
    const statuses = []
    for (let tab = 0; tab < MAX_LOGINS; tab += 1) {
      await startSignIn(browser, fake, LONG)
      statuses.push(await statusAt(browser.cookieHeader))
    }
    // Four login cookies of 1.8 KB each beside 11.4 KB of session would get 431 from the third on.
    expect(statuses).toEqual([200, 200, 200, 200])
    expect(browser.cookieHeader.length).toBeLessThanOrEqual(COOKIE_BYTES)
    expect(loginCookiesOf(browser)).toHaveLength(1)
  })
})

describe("GET /app/auth/callback after sign-ins started at once", SIGN_IN, () => {
  it("clears what they left beyond the count, the newest kept", async () => {
    const browser = new Browser(await bootWeb(webEnv(fake)))
    // Each sign-in's request carries the same jar, so none of them sees the others' cookies.
    const started = await Promise.all(
      Array.from({ length: MAX_LOGINS + 2 }, (_, tab) =>
        startSignIn(browser, fake, `/app?t=${tab}`),
      ),
    )
    expect(loginCookiesOf(browser)).toHaveLength(MAX_LOGINS + 2)
    const callback = await browser.fetch(await fake.signIn(started[0].authorization))
    expect(callback.headers.get("location")).toBe("/app?t=0")
    expect(loginCookiesOf(browser)).toHaveLength(MAX_LOGINS)
  })
})
