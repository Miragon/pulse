/**
 * A write and the tool calls under way when it drops an engine's floors (`dropAfterWrite`): what
 * such a call read may be from before the write, however late it reads on, so it shares it only with
 * the calls under way beside it. A call that began after the write gets none of it, neither a kept
 * answer nor a read still out, or a caller told to check the state would read the one from before
 * its write.
 */

import { AsyncLocalStorage } from "node:async_hooks"
import { describe, expect, it } from "vitest"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { noteCall } from "./calls-before-writes.js"
import { floor, type Reading } from "./floor.js"
import { clusterOver } from "./floor.test-support.js"
import { dropAfterWrite } from "./per-engine.js"

/** A cluster's floor, which every caller shares, each read of it answered with its number. */
function counted() {
  const { engine } = clusterOver()
  let reads = 0
  const counts = floor(
    async (_: Reading, until: Promise<void>) => {
      const read = ++reads
      await until
      return read
    },
    { by: () => "counts" },
  )
  return {
    owner: engine.backend,
    read: (until: Promise<void> = Promise.resolve()) => counts(engine, until),
    peek: () => counts.peek(engine, Promise.resolve()),
  }
}

/** A tool call that began now, as the module's registrar notes it: it runs what the test hands it. */
const beganNow = () =>
  runWithMcpRequestInfo({}, () => {
    noteCall()
    return AsyncLocalStorage.snapshot()
  })

describe("a call under way while a write drops the floors", () => {
  it("keeps what it reads after the write from every later call, not from those beside it", async () => {
    const { owner, read, peek } = counted()
    const overlapping = beganNow()
    const beside = beganNow()
    dropAfterWrite(owner)

    expect(await Promise.all([overlapping(() => read()), beside(() => read())])).toEqual([1, 1])
    expect(await overlapping(() => read())).toBe(1)
    expect(overlapping(peek)).toBe(1)

    const later = beganNow()
    expect(later(peek)).toBeUndefined()
    expect(await later(() => read())).toBe(2)
    // The floor holds the later call's, for every caller, and the overlapping call keeps its own.
    expect(await beganNow()(() => read())).toBe(2)
    expect(await overlapping(() => read())).toBe(1)
  })

  it("lets no later call join a read it still waits on", async () => {
    const { owner, read } = counted()
    const overlapping = beganNow()
    dropAfterWrite(owner)

    let answer: () => void = () => undefined
    const slow = overlapping(() => read(new Promise((resolve) => (answer = resolve))))
    expect(await beganNow()(() => read())).toBe(2)
    answer()
    expect(await slow).toBe(1)
    expect(await beganNow()(() => read())).toBe(2)
  })

  it("shares nothing with a call that began before an earlier write", async () => {
    const { owner, read } = counted()
    const first = beganNow()
    dropAfterWrite(owner)
    const second = beganNow()
    dropAfterWrite(owner)

    expect(await first(() => read())).toBe(1)
    expect(await second(() => read())).toBe(2)
    expect(await beganNow()(() => read())).toBe(3)
  })

  it("reads anew after a second write too, its own or another's", async () => {
    const { owner, read, peek } = counted()
    const call = beganNow()
    const beside = beganNow()
    dropAfterWrite(owner)
    expect(await call(() => read())).toBe(1)
    dropAfterWrite(owner)

    expect(call(peek)).toBeUndefined()
    expect(await call(() => read())).toBe(2)
    // One interval still: what either reads after the second write, both share.
    expect(await beside(() => read())).toBe(2)
  })

  it("shares the floors of an engine no write went to since it began", async () => {
    const { owner, read } = counted()
    dropAfterWrite(owner)
    const call = beganNow()
    dropAfterWrite({})

    expect(await call(() => read())).toBe(1)
    expect(await beganNow()(() => read())).toBe(1)
  })
})
