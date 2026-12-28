/**
 * The runtime a floor and a view read an engine through (floor.ts), and floors of both forms over
 * each other. The outermost build under way holds one runtime an engine, a cluster's builds each a
 * part of it, so what one read of the cluster the others do not read again; it goes with that
 * build, so a call that wrote reads anew after its write.
 */

import { setFlagsFromString } from "node:v8"
import { runInNewContext } from "node:vm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8Runtime, type CamundaTransport } from "@miragon/pulse-c8-core"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { currentMcpCall, runWithMcpRequestInfo } from "@miragon/pulse-widget-shell/server"
import { edgeView, enrichment, floor, type FloorReading, type Reading, view } from "./floor.js"
import {
  at,
  cancellation,
  clusterOver,
  deferred,
  instant,
  keepsAt,
  refused,
  T0,
} from "./floor.test-support.js"
import { createOwnerCache, dropAfterWrite } from "./per-engine.js"
import type { ResolvedContractEngine } from "./resolve-engine.js"
import { partOf } from "./runtime-parts.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

/** A cluster that runs `state.running` instances, over c8-core's runtime, and the counts sent. */
function cluster() {
  const state = { running: 1 }
  const sent: string[] = []
  const answer = (route: string) => {
    if (route === "/topology") return Promise.resolve({ gatewayVersion: "8.10.9", brokers: [] })
    sent.push(route)
    const page = { totalItems: state.running, hasMoreTotalItems: false }
    return Promise.resolve({ items: [], page })
  }
  const transport: CamundaTransport = {
    get: answer,
    post: answer,
    text: answer as unknown as CamundaTransport["text"],
    failure: () => undefined,
  }
  const wordsOf = () => ({ message: "failed" })
  const over = () => C8Runtime.over(transport, { wordsOf, currentCall: currentMcpCall })
  const runtime = vi.fn(over)
  const engine = { engineId: "c8", dialect: "c8", backend: { runtime } }
  return { engine: engine as unknown as ResolvedContractEngine, runtime, over, sent, state }
}

const inACall = <T>(call: () => Promise<T>): Promise<T> => runWithMcpRequestInfo({}, call)

const countOf = async ({ runtime }: Reading) => (await runtime.countInstances({})).count

describe("the runtime the builds under way share", () => {
  it("is one for every floor and view of a feed, so each count is read once", async () => {
    const { engine, runtime, sent } = cluster()
    const [ofFloor, ofView] = [floor(countOf), view(countOf)]
    const counts = await inACall(() =>
      edgeView(() =>
        Promise.all([ofFloor(engine), ofView(engine), view(() => ofView(engine))(engine)]),
      ),
    )

    expect(counts).toEqual([1, 1, 1])
    expect(runtime).toHaveBeenCalledTimes(1)
    expect(sent).toHaveLength(1)
  })

  it("is c8-core's own where it is, and none is built by a read that takes none", async () => {
    const { engine, runtime } = cluster()
    await view(() => Promise.resolve(1))(engine)
    expect(runtime).not.toHaveBeenCalled()

    const own = view((reading: Reading) => Promise.resolve(reading.runtime instanceof C8Runtime))
    expect(await own(engine)).toBe(true)
  })

  it.each<[string, (engine: ResolvedContractEngine) => void]>([
    ["and drops the engine's floors", ({ backend }) => dropAfterWrite(backend)],
    ["and drops nothing", () => undefined],
  ])("goes with the outermost of them: a call that writes %s reads anew", async (_how, wrote) => {
    const { engine, state, sent } = cluster()
    const count = view(countOf)
    await inACall(async () => {
      expect(await edgeView(() => count(engine))).toBe(1)
      state.running = 2
      wrote(engine)
      expect(await edgeView(() => count(engine))).toBe(2)
      expect(await count(engine)).toBe(2)
    })

    expect(sent).toHaveLength(3)
  })

  it("dates an answer by the count another part of the call read before", async () => {
    const { engine } = cluster()
    const later = floor(async (reading: FloorReading) => ({
      n: await countOf(reading),
      asOf: reading.sentAt,
    }))
    const answer = await inACall(() =>
      edgeView(async () => {
        await view(countOf)(engine)
        at(10)
        return later(engine)
      }),
    )

    expect(answer).toEqual({ n: 1, asOf: instant(0) })
    expect(keepsAt(later, engine, 30)).toBe(false)
  })

  it("dates an old cache's answer by the count its build took through a part taken before", async () => {
    const { engine, sent } = cluster()
    const cache = createOwnerCache<Date>({ maxEntries: 1, maxCallers: 1, ttlMs: 30_000 })
    const peeked = () => cache.peek(engine.backend, "a")
    await inACall(() =>
      edgeView(async () => {
        await view(countOf)(engine)
        const part = partOf(engine)
        at(20)
        return cache(engine.backend, "a", async () => {
          await part.countInstances({})
          return new Date()
        })
      }),
    )
    expect(sent).toHaveLength(1)

    at(29.999)
    expect(peeked()).toBeDefined()
    at(30)
    expect(peeked()).toBeUndefined()
  })
})

describe("once a build ended, though a floor keeps what it read", () => {
  const collect = async () => {
    setFlagsFromString("--expose-gc")
    const gc = runInNewContext("gc") as () => void
    await new Promise((resolve) => setTimeout(resolve, 0))
    gc()
  }

  /** A cluster, and whether each runtime it built and each part taken of one is still held. */
  function watchedCluster() {
    const { engine, over } = cluster()
    const held: WeakRef<object>[] = []
    const runtime = () => {
      const whole = over()
      const part = whole.part.bind(whole)
      held.push(new WeakRef(whole))
      return Object.assign(whole, {
        part: () => {
          const taken = part()
          held.push(new WeakRef(taken))
          return taken
        },
      })
    }
    const watched = { ...engine, backend: { runtime } } as unknown as ResolvedContractEngine
    return { engine: watched, held: () => held.map((ref) => ref.deref() !== undefined) }
  }

  const diagram = () => floor(() => Promise.resolve("<xml/>"))

  /** Fails as a runtime's read does: `this` is on the stack of the failure and of its cause. */
  function failing(this: ProcessRuntime, failure: () => Error): Promise<string> {
    return Promise.reject(failure())
  }

  it.each<[string, (reading: Reading) => Promise<unknown>]>([
    ["answered", () => Promise.resolve()],
    ["failed", ({ runtime }) => failing.call(runtime, () => new Error("down"))],
    ["was cancelled", ({ runtime }) => enrichment(failing.call(runtime, cancellation))],
    [
      "was cancelled in a floor it asked",
      ({ engine, runtime }) => floor(() => failing.call(runtime, cancellation))(engine),
    ],
  ])("nothing holds the runtime of a call that %s", async (_how, ends) => {
    const { engine, held } = watchedCluster()
    const kept = diagram()
    const call = view(async (reading: Reading) => {
      await countOf(reading)
      await kept(engine)
      await ends(reading)
    })
    await inACall(() => edgeView(() => call(engine))).catch(() => undefined)
    await collect()

    expect(kept.peek(engine)).toBe("<xml/>")
    expect(held()).toEqual([false, false])
  })

  it.each<[string, (runtime: ProcessRuntime) => Promise<unknown>]>([
    ["answers", (runtime) => runtime.countInstances({})],
    ["is cancelled", (runtime) => enrichment(failing.call(runtime, cancellation)).catch(() => {})],
  ])("nothing holds the part a read takes that outlived it and %s", async (_how, reads) => {
    const { engine, held } = watchedCluster()
    const kept = diagram()
    const ended = deferred()
    const late: Promise<unknown>[] = []
    await inACall(() =>
      edgeView(async () => {
        await kept(engine)
        late.push(ended.promise.then(() => reads(partOf(engine))))
      }),
    )
    ended.resolve()
    await Promise.all(late.splice(0))
    await collect()

    expect(kept.peek(engine)).toBe("<xml/>")
    expect(held()).toEqual([false, false])
  })

  it("nothing holds the runtime whose read failed where the floor keeps the failure", async () => {
    const { engine, held } = watchedCluster()
    const cut = () => new Error("past the cap", { cause: new Error("cut") })
    const list = floor(({ runtime }: Reading) => failing.call(runtime, cut), {
      keepsFailure: () => true,
    })
    await expect(inACall(() => list(engine))).rejects.toThrow("past the cap")
    await collect()

    await expect(list(engine)).rejects.toThrow("past the cap")
    expect(held()).toEqual([false, false])
  })
})

describe("a floor and a cache of the constructor it replaces, one over the other", () => {
  /** Both forms of one that keeps what `read` answers, asked and looked at alike. */
  const FORMS = {
    floor: (read: () => Promise<unknown>) => {
      const kept = floor(read)
      return { ask: kept, peek: kept.peek }
    },
    cache: (read: () => Promise<unknown>) => {
      const kept = createOwnerCache<unknown>({
        maxEntries: 8,
        maxCallers: 4,
        ttlMs: 30_000,
        dropOnWrite: true,
      })
      return {
        ask: ({ backend }: ResolvedContractEngine) => kept(backend, "a", read),
        peek: ({ backend }: ResolvedContractEngine) => kept.peek(backend, "a"),
      }
    },
  }

  describe.each([
    ["floor", "cache"],
    ["cache", "floor"],
  ] as const)("a %s over a %s", (above, below) => {
    it("is as old as the answer it took", async () => {
      const { engine } = clusterOver()
      const inner = FORMS[below](() => Promise.resolve(1))
      const outer = FORMS[above](async () => ({ n: await inner.ask(engine), asOf: new Date() }))
      await inner.ask(engine)
      at(20)

      expect(await outer.ask(engine)).toEqual({ n: 1, asOf: instant(0) })
      at(29.999)
      expect(outer.peek(engine)).toBeDefined()
      at(30)
      expect(outer.peek(engine)).toBeUndefined()
    })

    it.each<[string, () => Promise<unknown>]>([
      ["misses a part", () => enrichment(refused(500))],
      ["failed", () => refused(500)],
      ["was still out", () => deferred().promise],
    ])("is kept for no one where the other %s", async (_why, read) => {
      const { engine } = clusterOver()
      const inner = FORMS[below](read)
      const outer = FORMS[above](() =>
        Promise.race([inner.ask(engine).catch(() => null), new Promise((r) => setTimeout(r, 5))]),
      )
      await outer.ask(engine)

      expect(outer.peek(engine)).toBeUndefined()
    })

    it("goes with it after a write, also one that came while it was read", async () => {
      const { engine } = clusterOver()
      const inner = FORMS[below](() => Promise.resolve(1))
      const outer = FORMS[above](() => inner.ask(engine))
      await outer.ask(engine)
      dropAfterWrite(engine.backend)
      expect([outer.peek(engine), inner.peek(engine)]).toEqual([undefined, undefined])

      const writes = FORMS[above](async () => {
        const read = await inner.ask(engine)
        dropAfterWrite(engine.backend)
        return read
      })
      await writes.ask(engine)
      expect([writes.peek(engine), inner.peek(engine)]).toEqual([undefined, undefined])
    })
  })
})
