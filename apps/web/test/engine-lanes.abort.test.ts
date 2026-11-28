import { describe, expect, it, vi } from "vitest"
import type { ToolCaller, ToolCallOptions, ToolResult } from "@miragon/pulse-widget-shell/widgets"
import { engineLanes } from "../src/engine-lanes.js"
import { ENGINE_SCREEN_FEED } from "../src/screens/engine/engine-feed.js"
import { FIND_FEED } from "../src/screens/search/search-reads.js"

/**
 * An engine's lane under its readers' signals (W2-2 of #691): a read no reader waits for any more
 * leaves its lane unsent where it was queued and is aborted where it was sent, so the call behind
 * it goes out at once; a call several readers joined runs on while one of them still waits.
 */

/** A call the fake caller holds until the test answers it; it fails once aborted, as fetch. */
interface Held {
  readonly name: string
  readonly args: Record<string, unknown>
  readonly options: ToolCallOptions | undefined
  readonly answer: () => void
}

function holdingCaller() {
  const held: Held[] = []
  const callTool = vi.fn<ToolCaller>(
    (name, args, options) =>
      new Promise<ToolResult>((resolve, reject) => {
        const answer = () => resolve({ structuredContent: args })
        held.push({ name, args, options, answer })
        options?.signal?.addEventListener("abort", () => reject(options.signal?.reason as Error))
      }),
  )
  const sent = () => held.map(({ args }) => args.text ?? args.engine)
  return { callTool, held, sent }
}

/** Lets the lanes send what they let through. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** What a call settled to: its result, or what it failed with. */
const settle = (call: Promise<unknown>) => call.catch((thrown: unknown) => thrown)

describe("an engine's lane under its readers' signals", () => {
  it("aborts the call under way that its reader left, and sends the one behind it at once", async () => {
    const { callTool, held, sent } = holdingCaller()
    const lanes = engineLanes(callTool)
    const first = new AbortController()
    const left = settle(lanes(FIND_FEED, { engine: "hung", text: "A" }, { signal: first.signal }))
    const next = lanes(
      FIND_FEED,
      { engine: "hung", text: "B" },
      { signal: new AbortController().signal },
    )
    await flush()
    expect(sent()).toEqual(["A"])
    const reason = new Error("The reader moved on.")
    first.abort(reason)
    expect(await left).toBe(reason)
    await flush()
    expect(sent()).toEqual(["A", "B"])
    expect(held[0]?.options?.signal?.aborted).toBe(true)
    held[1]?.answer()
    await expect(next).resolves.toEqual({ structuredContent: { engine: "hung", text: "B" } })
  })

  it("never sends a queued call its reader left, the one behind it going out once the call before settled", async () => {
    const { callTool, held, sent } = holdingCaller()
    const lanes = engineLanes(callTool)
    void lanes(ENGINE_SCREEN_FEED, { engine: "hung" })
    const queued = new AbortController()
    const left = settle(lanes(FIND_FEED, { engine: "hung", text: "A" }, { signal: queued.signal }))
    const next = lanes(FIND_FEED, { engine: "hung", text: "B" })
    await flush()
    queued.abort()
    await flush()
    expect(sent()).toEqual(["hung"])
    held[0]?.answer()
    expect(await left).toBeInstanceOf(DOMException)
    await flush()
    expect(sent()).toEqual(["hung", "B"])
    held[1]?.answer()
    await expect(next).resolves.toEqual({ structuredContent: { engine: "hung", text: "B" } })
  })

  it("queues anew a call that asks what a queued one its readers left asked", async () => {
    const { callTool, held, sent } = holdingCaller()
    const lanes = engineLanes(callTool)
    void lanes(ENGINE_SCREEN_FEED, { engine: "hung" })
    const queued = new AbortController()
    void settle(lanes(FIND_FEED, { engine: "hung", text: "A" }, { signal: queued.signal }))
    queued.abort()
    const again = lanes(
      FIND_FEED,
      { engine: "hung", text: "A" },
      { signal: new AbortController().signal },
    )
    await flush()
    held[0]?.answer()
    await flush()
    expect(sent()).toEqual(["hung", "A"])
    held[1]?.answer()
    await expect(again).resolves.toEqual({ structuredContent: { engine: "hung", text: "A" } })
  })

  it("runs a call on while a reader that joined it still waits, and cancels it once every reader left", async () => {
    const { callTool, held, sent } = holdingCaller()
    const lanes = engineLanes(callTool)
    void lanes(ENGINE_SCREEN_FEED, { engine: "hung" })
    const [one, two] = [new AbortController(), new AbortController()]
    const first = lanes(FIND_FEED, { engine: "hung", text: "A" }, { signal: one.signal })
    const second = lanes(FIND_FEED, { engine: "hung", text: "A" }, { signal: two.signal })
    expect(second).toBe(first)
    one.abort()
    await flush()
    held[0]?.answer()
    await flush()
    expect(sent()).toEqual(["hung", "A"])
    expect(held[1]?.options?.signal?.aborted).toBe(false)
    two.abort()
    expect(held[1]?.options?.signal?.aborted).toBe(true)
    await settle(first)
  })

  it("keeps a call a reader without a signal waits for, and one whose reader left before it asked never goes out", async () => {
    const { callTool, held, sent } = holdingCaller()
    const lanes = engineLanes(callTool)
    const left = new AbortController()
    const kept = lanes(FIND_FEED, { engine: "hung", text: "A" })
    void settle(lanes(FIND_FEED, { engine: "hung", text: "A" }, { signal: left.signal }))
    left.abort()
    await flush()
    expect(held[0]?.options?.signal?.aborted).toBe(false)
    held[0]?.answer()
    await expect(kept).resolves.toEqual({ structuredContent: { engine: "hung", text: "A" } })
    const gone = new AbortController()
    gone.abort()
    await settle(lanes(FIND_FEED, { engine: "hung", text: "B" }, { signal: gone.signal }))
    await flush()
    expect(sent()).toEqual(["A"])
  })

  it("hands a call past the lanes its options as they are, its signal included", async () => {
    const { callTool } = holdingCaller()
    const options = { signal: new AbortController().signal, refresh: true }
    void engineLanes(callTool)("engine_screen_process_data", { engine: "hung" }, options)
    expect(callTool).toHaveBeenCalledWith("engine_screen_process_data", { engine: "hung" }, options)
  })
})
