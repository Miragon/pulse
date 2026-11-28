import { describe, expect, it } from "vitest"
import { PageCallError } from "../page-reads/page-call-error.js"
import { PAGE_READ_TTL_MS, readerOf } from "../page-reads/page-reader.js"
import { createTestQueryClient } from "../test-view-host.js"
import { refusal, runtimeOf } from "./claude-runtime.test-support.js"
import { claudeToolCaller, type ClaudeMcpAnswer, type ClaudeRuntime } from "./claude-tool-caller.js"

/**
 * A Claude artifact's read the page left (W2-2 of #691). The runtime's `callTool` takes its cache
 * options alone, as the probe of 2026-11-25 saw it, and no member of its `mcp` namespace cancels a
 * call: the caller hands it no signal, drops the answer of a read the page left, never sends a read
 * cancelled before it went out, keeps the capability, and the page's next read of a call it left
 * goes to the runtime at once rather than waiting for the call it left. Plain Node, over a stubbed
 * runtime, as the mutation run reads it.
 */

const CONNECTOR = "Pulse"

/** A runtime whose every call waits until the test answers it, in the order called. */
function holdingRuntime() {
  const answers: Array<(answer: ClaudeMcpAnswer) => void> = []
  const stub = runtimeOf(() => new Promise<ClaudeMcpAnswer>((resolve) => answers.push(resolve)))
  return { ...stub, answers }
}

/** Lets the caller reach the runtime. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("a Claude artifact's read the page left", () => {
  it("is dropped: it rejects at once with its reason, and the runtime's late answer resolves nothing", async () => {
    const { runtime, calls, answers } = holdingRuntime()
    const callTool = claudeToolCaller({ connector: CONNECTOR, runtime })
    const left = new AbortController()
    const read = callTool(
      "engine_process_stats",
      { processDefinitionKey: "p" },
      { signal: left.signal },
    )
    await flush()
    const reason = new Error("The section unmounted.")
    left.abort(reason)
    await expect(read).rejects.toBe(reason)
    answers[0]?.({ payload: { late: true } })
    await flush()
    // The runtime gets its cache options alone: its call takes no signal.
    expect(calls).toEqual([
      [
        CONNECTOR,
        "engine_process_stats",
        { processDefinitionKey: "p" },
        { cache: { staleTime: PAGE_READ_TTL_MS, gcTime: 600_000 } },
      ],
    ])
  })

  it("is never sent where the page left it while the runtime gave the capability", async () => {
    let give: (mcp: unknown) => void = () => undefined
    const { runtime: answering, calls } = runtimeOf(() => Promise.resolve({ payload: {} }))
    const runtime: ClaudeRuntime = {
      use: () => new Promise((resolve) => (give = () => resolve(answering.use?.("mcp")))),
    }
    const callTool = claudeToolCaller({ connector: CONNECTOR, runtime })
    const left = new AbortController()
    const read = callTool("engine_process_stats", {}, { signal: left.signal })
    left.abort(new Error("The reader moved on."))
    give(undefined)
    await expect(read).rejects.toThrow("The reader moved on.")
    expect(calls).toEqual([])
  })

  it("keeps the capability, so the next read asks the runtime for none again", async () => {
    const { runtime, uses, answers } = holdingRuntime()
    const callTool = claudeToolCaller({ connector: CONNECTOR, runtime })
    const left = new AbortController()
    const read = callTool("engine_process_stats", {}, { signal: left.signal })
    await flush()
    left.abort()
    await expect(read).rejects.toThrow()
    const next = callTool("engine_process_stats", {})
    await flush()
    answers[1]?.({ payload: { n: 1 } })
    await expect(next).resolves.toEqual({ structuredContent: { n: 1 } })
    expect(uses()).toBe(1)
  })

  it("still forgets the capability where the runtime refused it while the page left the read", async () => {
    let refuse: () => void = () => undefined
    const { runtime: answering, uses } = runtimeOf(() => Promise.resolve({ payload: { n: 2 } }))
    let first = true
    const runtime: ClaudeRuntime = {
      use: (capability) => {
        if (!first) return answering.use?.(capability) ?? Promise.resolve(null)
        first = false
        return new Promise(
          (_resolve, reject) =>
            (refuse = () => void refusal("needs_reauth", "expired").catch(reject)),
        )
      },
    }
    const callTool = claudeToolCaller({ connector: CONNECTOR, runtime })
    const left = new AbortController()
    const read = callTool("engine_process_stats", {}, { signal: left.signal })
    left.abort()
    refuse()
    const thrown = await read.catch((error: unknown) => error)
    expect(thrown).toBeInstanceOf(PageCallError)
    expect((thrown as PageCallError).code).toBe("needs_reauth")
    await expect(callTool("engine_process_stats", {})).resolves.toEqual({
      structuredContent: { n: 2 },
    })
    expect(uses()).toBe(1)
  })

  it("frees the page's call: its next read of it goes to the runtime at once", async () => {
    const { runtime, calls, answers } = holdingRuntime()
    const callTool = claudeToolCaller({ connector: CONNECTOR, runtime })
    const client = createTestQueryClient()
    const run = (signal?: AbortSignal) =>
      readerOf(callTool, client, { timeZone: "UTC", now: () => new Date(0), signal })
    const left = new AbortController()
    const first = run(left.signal).call("engine_activity_counts", { processDefinitionKey: "p" })
    await flush()
    left.abort()
    await expect(first).rejects.toThrow()
    const next = run(new AbortController().signal).call("engine_activity_counts", {
      processDefinitionKey: "p",
    })
    await flush()
    expect(calls).toHaveLength(2)
    answers[1]?.({ payload: { counts: [] } })
    await expect(next).resolves.toEqual({ counts: [] })
    // The call it left answers late into nothing.
    answers[0]?.({ payload: { counts: ["stale"] } })
    await flush()
    expect(
      client.getQueryData([
        "pulse-page-reads",
        "call",
        null,
        "engine_activity_counts",
        { processDefinitionKey: "p" },
      ]),
    ).toEqual({ counts: [] })
  })
})
