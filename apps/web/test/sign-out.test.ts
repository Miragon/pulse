import { describe, expect, it, vi } from "vitest"
import { signOut } from "../src/sign-out.js"

const ORIGIN = "http://localhost"

/** The env of a sign-out over a fetch that answers `answer` (or fails), its places recorded. */
function envOf(answer: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const fetch = vi.fn<typeof globalThis.fetch>((input, init) => answer(input, init))
  const assign = vi.fn<(url: string) => void>()
  return { fetch, assign, origin: ORIGIN }
}

const CHANGED = { code: "session_changed", message: "Refused: an earlier session's token." }

/** The token a request to the logout route carried. */
const tokenOf = (init?: RequestInit) =>
  (init?.headers as Record<string, string> | undefined)?.["x-pulse-csrf"]

describe("signOut", () => {
  it("posts the CSRF token to the logout route and goes where the answer names", async () => {
    const env = envOf(() =>
      Promise.resolve(Response.json({ location: "https://idp.example/logout?client_id=web" })),
    )
    expect(await signOut("token-1", env)).toBe(true)
    expect(env.fetch).toHaveBeenCalledWith("/app/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { accept: "application/json", "x-pulse-csrf": "token-1" },
    })
    expect(env.assign).toHaveBeenCalledWith("https://idp.example/logout?client_id=web")
  })

  it("reads a path of the answer against the page's origin", async () => {
    const env = envOf(() =>
      Promise.resolve(Response.json({ location: "/app/signed-out?reason=signed_out_local" })),
    )
    expect(await signOut("t", env)).toBe(true)
    expect(env.assign).toHaveBeenCalledWith(`${ORIGIN}/app/signed-out?reason=signed_out_local`)
  })

  it("reads the token again and posts once more where a sign-in in another tab replaced the session", async () => {
    const env = envOf((input, init) => {
      if (input === "/app/api/session") {
        return Promise.resolve(Response.json({ name: "Bob Brown", csrf: "token-2", expiresAt: 0 }))
      }
      return Promise.resolve(
        tokenOf(init) === "token-2"
          ? Response.json({ location: "https://idp.example/logout" })
          : Response.json(CHANGED, { status: 403 }),
      )
    })
    expect(await signOut("token-1", env)).toBe(true)
    expect(env.fetch.mock.calls.map(([input, init]) => [input, tokenOf(init)])).toEqual([
      ["/app/auth/logout", "token-1"],
      ["/app/api/session", undefined],
      ["/app/auth/logout", "token-2"],
    ])
    expect(env.assign).toHaveBeenCalledWith("https://idp.example/logout")
  })

  it("posts once more without a token where the session ended meanwhile, which the server signs out alike", async () => {
    const env = envOf((input, init) => {
      if (input === "/app/api/session") return Promise.resolve(Response.json({}, { status: 401 }))
      return Promise.resolve(
        tokenOf(init) === ""
          ? Response.json({ location: "https://idp.example/logout" })
          : Response.json(CHANGED, { status: 403 }),
      )
    })
    expect(await signOut("token-1", env)).toBe(true)
    expect(env.assign).toHaveBeenCalledWith("https://idp.example/logout")
  })

  it.each([
    ["a refusal", () => Promise.resolve(Response.json({ message: "no" }, { status: 403 }))],
    ["a refusal once more", () => Promise.resolve(Response.json(CHANGED, { status: 403 }))],
    ["a failed request", () => Promise.reject(new TypeError("fetch failed"))],
    ["an answer that is no JSON", () => Promise.resolve(new Response("<html>"))],
    ["an answer without a place", () => Promise.resolve(Response.json({ next: "/" }))],
    ["a script URL", () => Promise.resolve(Response.json({ location: "javascript:alert(1)" }))],
    ["a place that is no URL", () => Promise.resolve(Response.json({ location: "http://[" }))],
    [
      "a session that could not be read",
      (input: RequestInfo | URL) =>
        input === "/app/api/session"
          ? Promise.resolve(Response.json({}, { status: 500 }))
          : Promise.resolve(Response.json(CHANGED, { status: 403 })),
    ],
  ])("stays on the page after %s", async (_, answer) => {
    const env = envOf(answer)
    expect(await signOut("t", env)).toBe(false)
    expect(env.assign).not.toHaveBeenCalled()
  })
})
