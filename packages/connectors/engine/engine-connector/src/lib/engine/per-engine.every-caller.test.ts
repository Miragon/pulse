/**
 * A cache whose answers every caller shares (`shared`, owner decision Q9 of #767): an engine
 * every caller reads through the server's one client, a Camunda 8 cluster, answers each alike, so
 * a second caller within the TTL joins the first one's read and kept answer, while a cache without
 * it keeps each caller's apart (per-engine.test.ts).
 */

import { describe, expect, it } from "vitest"
import { runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { createOwnerCache } from "./per-engine.js"

/** `call` as the caller `user`, signed in with a token of its own. */
const as = <T>(user: string, call: () => Promise<T>) =>
  runWithMcpRequestInfo({ authUserId: user, authorization: `Bearer ${user}` }, call)

/** A cache over `owner` with a clock the test moves, counting its reads. */
function counted(shared: boolean) {
  let clock = 0
  let reads = 0
  const cache = createOwnerCache<number>({
    maxEntries: 2,
    maxCallers: 1,
    ttlMs: 1000,
    now: () => clock,
    shared,
  })
  const owner = {}
  const read = (id = "a") => cache(owner, id, () => Promise.resolve(++reads))
  return {
    read,
    peek: (id = "a") => cache.peek(owner, id),
    reads: () => reads,
    later: (ms: number) => (clock += ms),
  }
}

describe("createOwnerCache: shared", () => {
  it("answers every caller from one read until its TTL runs out", async () => {
    const cache = counted(true)

    expect(await as("ada", () => cache.read())).toBe(1)
    expect(await as("bob", () => cache.read())).toBe(1)
    expect(await cache.read()).toBe(1)
    expect(await as("cid", () => Promise.resolve(cache.peek()))).toBe(1)

    cache.later(1000)
    expect(await as("bob", () => cache.read())).toBe(2)
    expect(cache.reads()).toBe(2)
  })

  it("shares a read still out with a caller who asks meanwhile", async () => {
    const cache = counted(true)

    const [ada, bob] = await Promise.all([
      as("ada", () => cache.read()),
      as("bob", () => cache.read()),
    ])

    expect([ada, bob]).toStrictEqual([1, 1])
  })

  it("keeps its entries within the one caller's bound", async () => {
    const cache = counted(true)

    await as("ada", () => cache.read("a"))
    await as("bob", () => cache.read("b"))
    await as("cid", () => cache.read("c"))

    expect(await as("ada", () => cache.read("b"))).toBe(2)
    expect(await as("bob", () => cache.read("a"))).toBe(4)
  })

  it("reads per caller without it", async () => {
    const cache = counted(false)

    expect(await as("ada", () => cache.read())).toBe(1)
    expect(await as("bob", () => cache.read())).toBe(2)
  })
})
