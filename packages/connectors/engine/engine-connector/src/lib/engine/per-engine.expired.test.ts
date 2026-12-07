/**
 * A cache drops its answers past their TTL (`dropExpired`): once a TTL at most, keeping an answer
 * drops every caller's answers that no longer answer, so at a keep that sweeps its bound evicts no
 * live answer while an expired one stays, and a cache without an entry bound (`maxEntries:
 * Infinity`, a cluster's count of a process's jobs without retries) holds, as it keeps an answer,
 * none that expired more than a TTL before.
 */

import { describe, expect, it } from "vitest"
import { createOwnerCache } from "./per-engine.js"

/** A cache of two answers with a TTL of 30, over a clock the test moves, counting its reads. */
function counted(maxEntries = 2) {
  let clock = 0
  let reads = 0
  const cache = createOwnerCache<number>({
    maxEntries,
    maxCallers: 1,
    ttlMs: 30,
    now: () => clock,
  })
  const owner = {}
  return {
    read: (id: string) => cache(owner, id, () => Promise.resolve(++reads)),
    reads: () => reads,
    at: (time: number) => (clock = time),
  }
}

describe("createOwnerCache: answers past their TTL", () => {
  it("drops an expired answer before its bound evicts a live one", async () => {
    const cache = counted()

    await cache.read("x")
    cache.at(20)
    await cache.read("y")
    cache.at(25)
    expect(await cache.read("x")).toBe(1)
    cache.at(31)
    expect(await cache.read("z")).toBe(3)
    cache.at(35)

    expect(await cache.read("y")).toBe(2)
    expect(cache.reads()).toBe(3)
  })

  it("keeps every answer within its TTL where it has no entry bound, and reads each anew after", async () => {
    const cache = counted(Infinity)
    const ids = Array.from({ length: 300 }, (_, n) => `id-${String(n)}`)

    for (const id of ids) await cache.read(id)
    cache.at(29)
    for (const id of ids) await cache.read(id)
    expect(cache.reads()).toBe(300)

    cache.at(30)
    expect(await cache.read("id-0")).toBe(301)
  })
})
