// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import { createViewRuntime, type ViewTransport } from "./view-runtime.js"

/**
 * A chat's read under its signal (W2-2 of #691): the runtime hands it to ext-apps' callServerTool,
 * whose request options take one, so a read the view no longer waits for is aborted there and the
 * host is told the request was cancelled.
 */

interface Message {
  jsonrpc: "2.0"
  id?: string | number
  method?: string
  params?: Record<string, unknown>
  result?: unknown
}

/** A host that offers server tools, answers every request at once and holds every tool call. */
function holdingHost() {
  const sent: Message[] = []
  const transport = {
    onmessage: undefined as ((message: Message) => void) | undefined,
    onclose: undefined as (() => void) | undefined,
    onerror: undefined as ((error: Error) => void) | undefined,
    start: () => Promise.resolve(),
    close: () => {
      transport.onclose?.()
      return Promise.resolve()
    },
    send: (message: Message) => {
      sent.push(message)
      if (message.id === undefined || message.method === "tools/call") return Promise.resolve()
      const result =
        message.method === "ui/initialize"
          ? {
              protocolVersion: message.params?.protocolVersion,
              hostInfo: { name: "holding-host", version: "1.0.0" },
              hostCapabilities: { serverTools: {} },
              hostContext: {},
            }
          : {}
      queueMicrotask(() => transport.onmessage?.({ jsonrpc: "2.0", id: message.id, result }))
      return Promise.resolve()
    },
  }
  const of = (method: string) => sent.filter((message) => message.method === method)
  /** Answers every tool call held so far. */
  const answer = () => {
    for (const { id } of of("tools/call")) {
      transport.onmessage?.({ jsonrpc: "2.0", id, result: { content: [] } })
    }
  }
  return { transport: transport as unknown as ViewTransport, of, answer }
}

/** What a call came to within a moment: its answer's word, its failure's message, or none yet. */
const within = (call: Promise<unknown>) =>
  Promise.race([
    call.then(
      () => "answered",
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    ),
    new Promise((resolve) => setTimeout(() => resolve("still waiting"), 50)),
  ])

// Not disposed, as in view-runtime.test.ts: ext-apps' size observer outlives `close()`.
describe("a chat's read under its signal", () => {
  it("is aborted with it: the call fails at once and the host hears that its request was cancelled", async () => {
    const host = holdingHost()
    const runtime = createViewRuntime({ displayModes: ["inline"] }, { transport: host.transport })
    await runtime.connect()
    const cancel = new AbortController()
    const call = runtime.callTool("engine_screen_find_data", { text: "ORD-1" }, cancel.signal)
    const outcome = within(call)
    await expect.poll(() => host.of("tools/call")).toHaveLength(1)
    cancel.abort(new Error("The reader moved on."))
    // The SDK words the abort itself, its reason in its message.
    expect(await outcome).toContain("The reader moved on.")
    const [request] = host.of("tools/call")
    expect(host.of("notifications/cancelled").map(({ params }) => params?.requestId)).toEqual([
      request?.id,
    ])
  })

  it("runs on to its answer without one, as before", async () => {
    const host = holdingHost()
    const runtime = createViewRuntime({ displayModes: ["inline"] }, { transport: host.transport })
    await runtime.connect()
    const call = runtime.callTool("engine_screen_find_data", {})
    expect(await within(call)).toBe("still waiting")
    host.answer()
    expect(await within(call)).toBe("answered")
    expect(host.of("notifications/cancelled")).toEqual([])
  })
})
