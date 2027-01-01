// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { classifyError, describeError } from "./describe-error.js"
import { otherConnectorRefusal } from "./other-connector.js"
import { createViewRuntime, type ViewTransport } from "./view-runtime.js"
import { writeCall } from "./write-call.js"

/**
 * A write whose answer never came may have run: the server never hears that the view stopped
 * waiting in time to stop it. It reads as one that may have worked, never as a failure to try
 * again at once, which would run it twice. The failures are the real ones of the SDK a chat's view
 * runs on, over a host that holds every tool call.
 */

const MAY_HAVE_WORKED = "It may have worked anyway. Check the current state before you try again."
const hintOf = (error: unknown) => describeError(error, "en").hint

/** That the write failed, as one that surely ran nothing: a call that did not fail is none. */
function expectNothingRan(error: unknown) {
  expect(error).toBeInstanceOf(Error)
  expect(classifyError(error).mayHaveApplied).toBe(false)
}

interface Message {
  id?: string | number
  method?: string
  params?: Record<string, unknown>
}

const failureOf = (call: Promise<unknown>) =>
  call.then(
    () => undefined,
    (error: unknown) => error,
  )

interface Refusal {
  code: number
  message: string
}

/**
 * A host that answers the view's start, or refuses it with `refusesStart`, and holds every tool
 * call, or answers it with `error`.
 */
async function viewOn(host: { capabilities?: object; error?: Refusal; refusesStart?: Refusal }) {
  const transport = {
    onmessage: undefined as ((message: object) => void) | undefined,
    onclose: undefined as (() => void) | undefined,
    start: () => Promise.resolve(),
    close: () => Promise.resolve(transport.onclose?.()),
    send: ({ id, method, params }: Message) => {
      const held = method === "tools/call" && host.error === undefined
      if (id === undefined || held) return Promise.resolve()
      const result = {
        protocolVersion: params?.protocolVersion,
        hostInfo: { name: "holding-host", version: "1.0.0" },
        hostCapabilities: host.capabilities ?? { serverTools: {} },
        hostContext: {},
      }
      const error = method === "tools/call" ? host.error : host.refusesStart
      const answer = error === undefined ? { result } : { error }
      queueMicrotask(() => transport.onmessage?.({ jsonrpc: "2.0", id, ...answer }))
      return Promise.resolve()
    },
  }
  const runtime = createViewRuntime(
    { displayModes: ["inline"] },
    { transport: transport as unknown as ViewTransport },
  )
  await runtime.connect().catch(() => undefined)
  const { callTool } = runtime
  const write = writeCall((name, args) => callTool(name, { ...args }), "notes_delete_note", {})
  return { failure: failureOf(write), transport, callTool }
}

const failing = (error: unknown) =>
  failureOf(writeCall(() => Promise.reject(error as Error), "notes_delete_note", {}))

describe("a write whose answer never came", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("may have worked where the view stopped waiting after a minute", async () => {
    const { failure } = await viewOn({})
    await vi.advanceTimersByTimeAsync(60_000)
    const error = await failure
    expect((error as Error).message).toContain("Request timed out")
    expect(hintOf(error)).toBe(MAY_HAVE_WORKED)
  })

  it("may have worked where the connection to the host closed", async () => {
    const { failure, transport } = await viewOn({})
    await vi.advanceTimersByTimeAsync(0)
    transport.onclose?.()
    expect(hintOf(await failure)).toBe(MAY_HAVE_WORKED)
  })

  it.each([
    [-32001, "Request timed out"],
    [-32000, "Connection closed"],
    [-32603, "fetch failed"],
    [-32603, "Internal error"],
    [-32603, "[500] Internal Server Error"],
    // The server SDK's, of an answer the tool gave after it ran.
    [-32602, "Invalid tools/call result: content: Invalid input"],
  ])("may have worked where the host lost the server's answer: %i %s", async (code, message) => {
    const { failure } = await viewOn({ error: { code, message } })
    await vi.advanceTimersByTimeAsync(0)
    expect(hintOf(await failure)).toBe(MAY_HAVE_WORKED)
  })

  it.each([
    [-32602, "Tool notes_delete_note not found"],
    [-32602, 'Input validation error: Unknown key "n".'],
    [-32601, "Method not found"],
    [-32601, "This host runs no tools/call"],
    [-32600, "Invalid Request"],
    // A server's and a chat app's words for a tool they do not run.
    [-32602, "Tool notes_delete_note disabled"],
    [-32602, 'Tool "notes_delete_note" is not available to this app'],
    // The host's own connection to the server is gone, so it sent nothing on.
    [-32603, "Not connected"],
  ])("did not where the call was refused or never sent: %i %s", async (code, message) => {
    const { failure } = await viewOn({ error: { code, message } })
    await vi.advanceTimersByTimeAsync(0)
    expectNothingRan(await failure)
  })

  it("did not where the host runs no tool of the server, so none was sent", async () => {
    const { failure } = await viewOn({ capabilities: {} })
    await vi.advanceTimersByTimeAsync(0)
    expectNothingRan(await failure)
  })

  it("did not where the host never answered the view's start", async () => {
    const refusesStart = { code: -32603, message: "Internal error" }
    const { failure } = await viewOn({ refusesStart })
    await vi.advanceTimersByTimeAsync(0)
    expectNothingRan(await failure)
  })

  it("leaves a read that failed with the same error as it was: the SDK shares one", async () => {
    const { failure, transport, callTool } = await viewOn({})
    const read = failureOf(callTool("notes_list", {}))
    await vi.advanceTimersByTimeAsync(0)
    transport.onclose?.()
    expect(hintOf(await failure)).toBe(MAY_HAVE_WORKED)
    expectNothingRan(await read)
  })
})

describe("writeCall", () => {
  it("answers what the tool answered, decoded", async () => {
    const answer = { structuredContent: { deleted: true } }
    expect(await writeCall(() => Promise.resolve(answer), "notes_delete_note", {})).toEqual({
      deleted: true,
    })
  })

  it("leaves the tool's own failure to its words: it says itself whether it may have worked", async () => {
    const said = (text: string) =>
      failureOf(
        writeCall(
          () => Promise.resolve({ isError: true, content: [{ type: "text", text }] }),
          "notes_delete_note",
          {},
        ),
      )
    expectNothingRan(await said("[timeout] The engine did not respond within 30 s"))
    const applied = await said("[504] The DELETE may still have been applied; check")
    expect(hintOf(applied)).toBe(MAY_HAVE_WORKED)
  })

  it("keeps the failure's text and code, and what was thrown as its cause", async () => {
    const thrown = Object.assign(new Error("Request timed out"), { code: "REQUEST_TIMEOUT" })
    const error = await failing(thrown)
    expect(error).toMatchObject({ message: "Request timed out", code: "REQUEST_TIMEOUT" })
    expect((error as Error).cause).toBe(thrown)
    expect(describeError(error, "en").kind).toBe("timeout")
  })

  it.each([
    ["a text", "fetch failed"],
    ["an object with a message", { message: "fetch failed" }],
  ])("reads %s that is no error as the failure it says", async (_case, thrown) => {
    const error = await failing(thrown)
    expect(describeError(error, "en")).toMatchObject({ kind: "unreachable", hint: MAY_HAVE_WORKED })
  })

  it("says nothing of a call its host refused before it sent anything", async () => {
    const refusal = otherConnectorRefusal("notes_delete_note on other was not called.")
    expect(await failing(refusal)).toBe(refusal)
    expectNothingRan(refusal)
  })
})
