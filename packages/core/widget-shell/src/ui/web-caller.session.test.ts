import { describe, expect, it, vi } from "vitest"
import { classifyError, isPermanentError, isSessionEnded } from "./describe-error.js"
import { WebApiError, webToolCaller } from "./web-caller.js"

/**
 * The caller after a sign-in in another tab replaced the browser's session: the server refuses the
 * page's earlier CSRF token (`session_changed`), and the caller goes on with the current session's
 * token where it names the person the page shows, else tells the page.
 */

const PAGE = { name: "Alice Adams", csrf: "csrf-1" }
const RESULT = { content: [{ type: "text", text: "{}" }] }
const CHANGED = {
  code: "session_changed",
  message: "Refused: the page's CSRF token is an earlier session's.",
}

/**
 * The server's two routes as a page reaches them over the browser's session `held` (none where
 * `undefined`): the session route answers it, the call route refuses any other token. `gate`
 * holds the call route's answers until it resolves.
 */
function server(held: { name: string; csrf: string } | undefined, gate?: Promise<void>) {
  const state = { held, sessionReads: 0, sent: [] as string[] }
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    if (input === "/app/api/session") {
      state.sessionReads += 1
      if (state.held === undefined) return Response.json({ code: "signed_out" }, { status: 401 })
      return Response.json({ ...state.held, expiresAt: 0 })
    }
    const token = String((init?.headers as Record<string, string>)["x-pulse-csrf"])
    state.sent.push(token)
    await gate
    if (token === state.held?.csrf) return Response.json({ result: RESULT })
    return Response.json(CHANGED, { status: 403 })
  })
  return { fetch, state }
}

describe("webToolCaller after a sign-in in another tab", () => {
  it("goes on with the current session's token where it names the same person, keeps it and says so", async () => {
    const { fetch, state } = server({ name: "Alice Adams", csrf: "csrf-2" })
    const onSessionChanged = vi.fn()
    const onSessionRenewed = vi.fn()
    const callTool = webToolCaller(PAGE, { fetch, onSessionChanged, onSessionRenewed })
    expect(await callTool("engine_jobs_data", {})).toEqual(RESULT)
    expect(onSessionRenewed).toHaveBeenCalledOnce()
    expect(await callTool("engine_jobs_data", {})).toEqual(RESULT)
    expect(state.sent).toEqual(["csrf-1", "csrf-2", "csrf-2"])
    expect(state.sessionReads).toBe(1)
    expect(onSessionChanged).not.toHaveBeenCalled()
    // Only a call sent once more on the renewed token tells it, not one that went through at once.
    expect(onSessionRenewed).toHaveBeenCalledOnce()
  })

  it("sends a read once more with its signal, so a page that left it still frees its connection", async () => {
    const { fetch } = server({ name: "Alice Adams", csrf: "csrf-2" })
    const callTool = webToolCaller(PAGE, { fetch })
    const { signal } = new AbortController()
    expect(await callTool("engine_jobs_data", {}, { signal })).toEqual(RESULT)
    const calls = fetch.mock.calls.filter(([input]) => input !== "/app/api/session")
    expect(calls.map(([, init]) => init?.signal)).toEqual([signal, signal])
  })

  it("reads the session once for every call that meets the change at once", async () => {
    let open = () => {}
    const gate = new Promise<void>((resolve) => (open = resolve))
    const { fetch, state } = server({ name: "Alice Adams", csrf: "csrf-2" }, gate)
    const callTool = webToolCaller(PAGE, { fetch })
    const calls = [1, 2, 3].map((n) => callTool("engine_jobs_data", { n }))
    open()
    expect(await Promise.all(calls)).toEqual([RESULT, RESULT, RESULT])
    expect(state.sessionReads).toBe(1)
    expect(state.sent.filter((token) => token === "csrf-1")).toHaveLength(3)
  })

  it("goes on without reading the session again for a call sent before another renewed the token", async () => {
    let open = () => {}
    const gate = new Promise<void>((resolve) => (open = resolve))
    const { fetch, state } = server({ name: "Alice Adams", csrf: "csrf-2" })
    // The late call's refusal of the earlier token comes after the other call renewed it.
    const late = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const answer = await fetch(input, init)
      if (typeof init?.body === "string" && init.body.includes('"late":true')) await gate
      return answer
    })
    const callTool = webToolCaller(PAGE, { fetch: late })
    const second = callTool("engine_jobs_data", { late: true })
    expect(await callTool("engine_jobs_data", {})).toEqual(RESULT)
    open()
    expect(await second).toEqual(RESULT)
    expect(state.sessionReads).toBe(1)
    expect(state.sent).toEqual(["csrf-1", "csrf-1", "csrf-2", "csrf-2"])
  })

  it("tells the page and rejects where the session names another person: a reload shows it", async () => {
    const { fetch, state } = server({ name: "Bob Brown", csrf: "csrf-2" })
    const onSessionChanged = vi.fn()
    const onSignedOut = vi.fn()
    const callTool = webToolCaller(PAGE, { fetch, onSessionChanged, onSignedOut })
    const error = (await callTool("engine_jobs_data", {}).catch((thrown: unknown) => thrown)) as
      WebApiError | undefined
    expect(error).toBeInstanceOf(WebApiError)
    expect([error?.status, error?.code]).toEqual([403, "session_changed"])
    // The page's views step back from it as from an ended session: the frame's notice says it.
    expect(classifyError(error).kind).toBe("signedOut")
    expect(isSessionEnded(error)).toBe(true)
    expect(isPermanentError(error)).toBe(true)
    expect(onSessionChanged).toHaveBeenCalledOnce()
    expect(onSignedOut).not.toHaveBeenCalled()
    expect(state.sent).toEqual(["csrf-1"])
  })

  it("tells the page its session is gone where the browser holds none any more", async () => {
    const { fetch } = server(undefined)
    const onSessionChanged = vi.fn()
    const onSignedOut = vi.fn()
    const callTool = webToolCaller(PAGE, { fetch, onSessionChanged, onSignedOut })
    await expect(callTool("engine_jobs_data", {})).rejects.toMatchObject({
      code: "session_changed",
    })
    expect(onSignedOut).toHaveBeenCalledOnce()
    expect(onSessionChanged).not.toHaveBeenCalled()
  })

  it("tells the page the session changed where it cannot be read, and reads it again on the next call", async () => {
    const { fetch, state } = server({ name: "Alice Adams", csrf: "csrf-2" })
    let fails = true
    const flaky = vi.fn<typeof globalThis.fetch>((input, init) =>
      input === "/app/api/session" && fails
        ? Promise.reject(new TypeError("fetch failed"))
        : fetch(input, init),
    )
    const onSessionChanged = vi.fn()
    const onSessionRenewed = vi.fn()
    const callTool = webToolCaller(PAGE, { fetch: flaky, onSessionChanged, onSessionRenewed })
    await expect(callTool("engine_jobs_data", {})).rejects.toMatchObject({ status: 403 })
    expect(onSessionChanged).toHaveBeenCalledOnce()
    expect(onSessionRenewed).not.toHaveBeenCalled()
    fails = false
    expect(await callTool("engine_jobs_data", {})).toEqual(RESULT)
    expect(state.sessionReads).toBe(1)
    // The page withdraws what it said: the call went through on the renewed token.
    expect(onSessionRenewed).toHaveBeenCalledOnce()
  })

  it("sends a call once more at most: a renewed token refused again rejects", async () => {
    const { fetch, state } = server({ name: "Alice Adams", csrf: "csrf-2" })
    const refusing = vi.fn<typeof globalThis.fetch>((input, init) =>
      input === "/app/api/session"
        ? fetch(input, init)
        : Promise.resolve(Response.json(CHANGED, { status: 403 })),
    )
    const onSessionChanged = vi.fn()
    const onSessionRenewed = vi.fn()
    const callTool = webToolCaller(PAGE, { fetch: refusing, onSessionChanged, onSessionRenewed })
    await expect(callTool("engine_jobs_data", {})).rejects.toMatchObject({
      code: "session_changed",
    })
    expect(refusing.mock.calls.filter(([input]) => input === "/app/api/call")).toHaveLength(2)
    expect(state.sessionReads).toBe(1)
    // Another sign-in replaced the session once more before the call went again: the page says so.
    expect(onSessionChanged).toHaveBeenCalledOnce()
    expect(onSessionRenewed).not.toHaveBeenCalled()
  })

  it("tells the page nothing of the session where the call sent once more fails otherwise", async () => {
    const { fetch } = server({ name: "Alice Adams", csrf: "csrf-2" })
    let calls = 0
    const failing = vi.fn<typeof globalThis.fetch>((input, init) => {
      if (input === "/app/api/session") return fetch(input, init)
      calls += 1
      if (calls === 1) return Promise.resolve(Response.json(CHANGED, { status: 403 }))
      return Promise.resolve(Response.json({ message: "Engine down" }, { status: 503 }))
    })
    const onSessionChanged = vi.fn()
    const onSessionRenewed = vi.fn()
    const callTool = webToolCaller(PAGE, { fetch: failing, onSessionChanged, onSessionRenewed })
    await expect(callTool("engine_jobs_data", {})).rejects.toMatchObject({ status: 503 })
    expect(onSessionChanged).not.toHaveBeenCalled()
    expect(onSessionRenewed).not.toHaveBeenCalled()
  })
})
