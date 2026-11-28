import { describe, expect, it } from "vitest"
import type { ToolResult } from "../../protocol/tool-result.js"
import type { ToolCaller } from "../browser-view-host.js"
import { createTestQueryClient } from "../test-view-host.js"
import type { ToolCallOptions } from "../view-host.js"
import { createPageReader, readerOf, refreshPageReads, untilAborted } from "./page-reader.js"

/**
 * A page's calls under its reads' signals (W2-2 of #691): each call takes a signal of its own,
 * which aborts where the call is cancelled, by the page's Refresh or once every read that waited
 * for it left (its signal aborted); a read that left rejects at once and sends nothing more, and
 * the next read of a call it left is sent anew. Plain Node, as the mutation run reads it.
 */

/** A call the caller holds until the test answers it; it fails once its signal aborts, as fetch. */
interface Held {
  readonly tool: string
  readonly options: ToolCallOptions | undefined
  readonly answer: (value: unknown) => void
}

function holdingCaller() {
  const held: Held[] = []
  const callTool: ToolCaller = (tool, _args, options) =>
    new Promise<ToolResult>((resolve, reject) => {
      held.push({ tool, options, answer: (value) => resolve({ structuredContent: value }) })
      options?.signal?.addEventListener("abort", () => reject(options.signal?.reason as Error))
    })
  /** Whether the call at `index` was aborted, and that it took a signal at all. */
  const aborted = (index: number): boolean => {
    const signal = held[index]?.options?.signal
    if (signal === undefined) throw new Error(`call ${String(index)} took no signal`)
    return signal.aborted
  }
  return { callTool, held, aborted }
}

const NOW = () => new Date("2026-11-25T10:00:00.000Z")

/** A run's reader under `signal`, over `client`. */
const runOf = (callTool: ToolCaller, client = createTestQueryClient(), signal?: AbortSignal) =>
  readerOf(callTool, client, { timeZone: "UTC", now: NOW, signal })

/** Lets the calls settle what they settle. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("a page's call under its reads' signals", () => {
  it("takes a signal of its own, which the page's Refresh aborts", async () => {
    const { callTool, held, aborted } = holdingCaller()
    const client = createTestQueryClient()
    const read = createPageReader(callTool, { client }).call("engine_process_stats")
    const failed = read.catch((thrown: unknown) => thrown)
    await flush()
    expect(aborted(0)).toBe(false)
    await refreshPageReads(client)
    expect(aborted(0)).toBe(true)
    expect(held).toHaveLength(1)
    await failed
  })

  it("is aborted once the one read waiting for it left, which rejects at once; the next read sends it anew", async () => {
    const { callTool, held, aborted } = holdingCaller()
    const client = createTestQueryClient()
    const left = new AbortController()
    const first = runOf(callTool, client, left.signal).call("engine_screen_find_data", { q: 1 })
    await flush()
    const reason = new Error("The reader moved on.")
    left.abort(reason)
    await expect(first).rejects.toBe(reason)
    expect(aborted(0)).toBe(true)
    const next = runOf(callTool, client, new AbortController().signal).call(
      "engine_screen_find_data",
      { q: 1 },
    )
    await flush()
    expect(held).toHaveLength(2)
    expect(aborted(1)).toBe(false)
    held[1]?.answer({ found: 1 })
    await expect(next).resolves.toEqual({ found: 1 })
    expect(held[1]?.options?.refresh).toBe(false)
  })

  it("runs on while another read still waits for it, and is aborted once that one left too", async () => {
    const { callTool, held, aborted } = holdingCaller()
    const client = createTestQueryClient()
    const [one, two] = [new AbortController(), new AbortController()]
    const first = runOf(callTool, client, one.signal).call("engine_activity_counts")
    const second = runOf(callTool, client, two.signal).call("engine_activity_counts")
    await flush()
    expect(held).toHaveLength(1)
    one.abort()
    await expect(first).rejects.toThrow()
    expect(aborted(0)).toBe(false)
    two.abort()
    await expect(second).rejects.toThrow()
    expect(aborted(0)).toBe(true)
  })

  it("runs on for a read without a signal (a recorder's) however the others leave", async () => {
    const { callTool, held, aborted } = holdingCaller()
    const client = createTestQueryClient()
    const recorded = createPageReader(callTool, { client }).call("engine_activity_counts")
    const left = new AbortController()
    const leaving = runOf(callTool, client, left.signal).call("engine_activity_counts")
    await flush()
    left.abort()
    await expect(leaving).rejects.toThrow()
    expect(aborted(0)).toBe(false)
    held[0]?.answer({ n: 3 })
    await expect(recorded).resolves.toEqual({ n: 3 })
  })

  it("is observed by each read while it waits, an observer that reads nothing itself and keeps the call's options", async () => {
    const { callTool, held } = holdingCaller()
    const client = createTestQueryClient()
    const read = runOf(callTool, client, new AbortController().signal).call("engine_bpmn_xml")
    await flush()
    const [query] = client.getQueryCache().getAll()
    expect(query?.observers).toHaveLength(1)
    // Not active: the page's Refresh never reads it again itself, as before a read observed it.
    expect(query?.isActive()).toBe(false)
    expect(query?.options).toMatchObject({ retry: false, networkMode: "always", staleTime: 30_000 })
    held[0]?.answer("<xml/>")
    await expect(read).resolves.toBe("<xml/>")
    expect(query?.observers).toHaveLength(0)
  })

  it("is never sent by a read that left before it called, which rejects with its reason", async () => {
    const { callTool, held } = holdingCaller()
    const left = new AbortController()
    const reason = new Error("The section unmounted.")
    left.abort(reason)
    await expect(runOf(callTool, undefined, left.signal).call("engine_process_stats")).rejects.toBe(
      reason,
    )
    expect(held).toEqual([])
  })
})

describe("untilAborted", () => {
  it("settles as the promise does without a signal, or with one that never aborts", async () => {
    const answer = Promise.resolve(1)
    expect(untilAborted(answer, undefined)).toBe(answer)
    await expect(untilAborted(Promise.resolve(2), new AbortController().signal)).resolves.toBe(2)
    const failure = new Error("down")
    await expect(untilAborted(Promise.reject(failure), new AbortController().signal)).rejects.toBe(
      failure,
    )
  })

  it("rejects with the signal's reason once it aborts, or at once where it already did, dropping what comes later", async () => {
    let answer: (value: number) => void = () => undefined
    const late = new Promise<number>((resolve) => (answer = resolve))
    const cancel = new AbortController()
    const waited = untilAborted(late, cancel.signal)
    cancel.abort("moved on")
    answer(1)
    await expect(waited).rejects.toBe("moved on")
    const before = new AbortController()
    before.abort("gone")
    await expect(untilAborted(new Promise<never>(() => undefined), before.signal)).rejects.toBe(
      "gone",
    )
  })
})
