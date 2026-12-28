/**
 * What a cache learns of its answers from their own builds (`BuildRecord`), through the caches'
 * constructors: an answer goes with the oldest read it stands on and is kept for no one where it
 * misses a part, in every order a build may meet another cache's answer (read now, joined, kept by a
 * call long over, peeked at), do without a read or lose its caller.
 */

import { setFlagsFromString } from "node:v8"
import { runInNewContext } from "node:vm"
import type { Client } from "@miragon/pulse-c7-client"
import { beforeEach, describe, expect, it } from "vitest"
import { enrichment } from "../../data/contract/enrichment.js"
import { optional } from "../../data/engine-reads.js"
import { BuildRecord } from "./build-record.js"
import { EngineRequestError } from "./engine-error.js"
import { answerOf, outcomeOf, outcomeOptions, type Outcome } from "./kept-failures.js"
import { createOwnerCache, createTurn } from "./per-engine.js"

const TTL = 1000

let clock = 0
beforeEach(() => {
  clock = 0
})

type Options<T> = Partial<Parameters<typeof createOwnerCache<T>>[0]>

const BOUNDS = { maxEntries: 8, maxCallers: 4, ttlMs: TTL, now: () => clock }

const cacheOf = <T>(options: Options<T> = {}) => createOwnerCache<T>({ ...BOUNDS, ...options })

/** A cache of one answer: `ask` reads it with `build`, `builds` counts how often it was built. */
function counted<T>(build: () => Promise<T>, options: Options<T> = {}) {
  const cache = cacheOf<T>(options)
  const owner = {}
  let builds = 0
  const read = () => {
    builds += 1
    return build()
  }
  return {
    ask: () => cache(owner, "a", read),
    peek: () => cache.peek(owner, "a"),
    builds: () => builds,
  }
}

function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Whether the next `ask` at `time` reads again. */
async function readsAgainAt(cache: ReturnType<typeof counted>, time: number): Promise<boolean> {
  clock = time
  const before = cache.builds()
  await cache.ask()
  return cache.builds() > before
}

const failure = (kind: "http" | "cancelled", httpStatus?: number, type?: string) =>
  new EngineRequestError(kind, { kind, engineMessage: kind, engineId: "a", httpStatus, type })

const down = () => Promise.reject(failure("http", 500))
const nothing = () => null

describe("the age of an answer: the oldest read it stands on", () => {
  it.each<[string, (inner: ReturnType<typeof counted<number>>) => Promise<unknown>]>([
    ["kept by a call long over", (inner) => inner.ask()],
    ["peeked at", (inner) => Promise.resolve(inner.peek())],
  ])("is that of another cache's answer %s", async (_order, take) => {
    const inner = counted(() => Promise.resolve(1))
    const outer = counted(() => take(inner))
    await inner.ask()
    clock = 600
    await outer.ask()

    expect(await readsAgainAt(outer, 999)).toBe(false)
    expect(await readsAgainAt(outer, 1000)).toBe(true)
  })

  it("is that of another cache's read which was out as the build asked for it", async () => {
    const out = deferred<number>()
    const inner = counted(() => out.promise)
    const outer = counted(() => inner.ask())
    const first = inner.ask()
    clock = 600
    const joining = outer.ask()
    clock = 700
    out.resolve(1)
    await Promise.all([first, joining])

    expect(await readsAgainAt(outer, 999)).toBe(false)
    expect(await readsAgainAt(outer, 1000)).toBe(true)
  })

  it("is that of the oldest answer however many caches lie between", async () => {
    const inner = counted(() => Promise.resolve(1))
    const middle = counted(() => inner.ask())
    const outer = counted(() => middle.ask())
    await inner.ask()
    clock = 300
    await middle.ask()
    clock = 600
    await outer.ask()

    expect(await readsAgainAt(outer, 1000)).toBe(true)
  })

  it("is the older of what `readAt` states and what the build stands on", async () => {
    const inner = counted(() => Promise.resolve(1))
    await inner.ask()
    clock = 600
    const learned = counted(() => inner.ask(), { readAt: () => 300 })
    const stated = counted(() => inner.ask(), { readAt: () => -100 })
    await Promise.all([learned.ask(), stated.ask()])

    expect(await readsAgainAt(stated, 899)).toBe(false)
    expect(await readsAgainAt(stated, 900)).toBe(true)
    expect(await readsAgainAt(learned, 999)).toBe(false)
    expect(await readsAgainAt(learned, 1000)).toBe(true)
  })

  it("is its own where the build stood on an answer that only identifies something", async () => {
    const diagram = counted(() => Promise.resolve("<xml/>"), { ageless: true })
    const outer = counted(async () => [await diagram.ask(), diagram.peek()])
    await diagram.ask()
    clock = 600
    await outer.ask()

    expect(await readsAgainAt(outer, 1599)).toBe(false)
    expect(await readsAgainAt(outer, 1600)).toBe(true)
  })

  it("keeps no answer read longer than the TTL, which takes no live one's place", async () => {
    const cache = cacheOf<number>({ maxEntries: 1, maxCallers: 1 })
    const owner = {}
    const out = deferred<number>()
    const slow = cache(owner, "slow", () => out.promise)
    clock = 600
    await cache(owner, "live", () => Promise.resolve(2))
    clock = TTL
    out.resolve(1)
    await slow

    expect([cache.peek(owner, "slow"), cache.peek(owner, "live")]).toEqual([undefined, 2])
  })
})

describe("the age of an answer that waited its engine's turn", () => {
  /** A cache whose read waits its turn behind one the test lets go. */
  function behindAnother<T>(build: () => Promise<T>) {
    const turn = createTurn()
    const client = { interceptors: {} } as unknown as Client
    const before = deferred()
    const running = turn(client, () => before.promise)
    const queued = counted(() => turn(client, build), { waitsTurn: true })
    const turnComes = async () => {
      before.resolve()
      await running
    }
    return { queued, turnComes }
  }

  it("runs from its turn, not from its call and not from its answer", async () => {
    const out = deferred<number>()
    const { queued, turnComes } = behindAnother(() => out.promise)
    const first = queued.ask()
    clock = 5000
    await turnComes()
    clock = 5400
    out.resolve(1)
    await first

    expect(await readsAgainAt(queued, 5999)).toBe(false)
    expect(await readsAgainAt(queued, 6000)).toBe(true)
  })

  it("is that of an older answer it took in its turn", async () => {
    const inner = counted(() => Promise.resolve(1))
    const { queued, turnComes } = behindAnother(() => inner.ask())
    const first = queued.ask()
    clock = 5000
    await inner.ask()
    clock = 5600
    await turnComes()
    await first

    expect(await readsAgainAt(queued, 5999)).toBe(false)
    expect(await readsAgainAt(queued, 6000)).toBe(true)
  })
})

describe("an answer that misses a part is kept for no one", () => {
  it.each<[string, () => Promise<unknown>]>([
    ["an enrichment of Camunda 7 failed", () => optional(down())],
    ["an enrichment through the contract failed", () => enrichment(down(), { part: false })],
    ["its engine refused a part for good", () => optional(Promise.reject(failure("http", 403)))],
    ["it did without another cache's failed read", () => counted(down).ask().catch(nothing)],
    [
      "it did without the failed read of one that only identifies something, as an enrichment",
      () => optional(counted(down, { ageless: true }).ask()),
    ],
  ])("where %s", async (_why, build) => {
    const cache = counted(build)

    expect(await cache.ask()).toBeNull()
    expect(await readsAgainAt(cache, 0)).toBe(true)
  })

  it.each<[string, Options<unknown>]>([
    ["another cache's answer it asked for", {}],
    ["one that only identifies something", { ageless: true }],
  ])("where %s misses one", async (_what, options) => {
    const inner = counted(() => optional(down()), options)
    const outer = counted(() => inner.ask())
    await outer.ask()

    expect(await readsAgainAt(outer, 0)).toBe(true)
  })

  it("where another cache's read which was out as the build asked for it misses one", async () => {
    const out = deferred<number>()
    const inner = counted(() => optional(out.promise))
    const outer = counted(() => inner.ask())
    const first = inner.ask()
    const joining = outer.ask()
    out.reject(failure("http", 500))
    await Promise.all([first, joining])

    expect(inner.builds()).toBe(1)
    expect(await readsAgainAt(outer, 0)).toBe(true)
  })

  it("where a part was still out as the build answered", async () => {
    const out = deferred<number>()
    const cache = counted(() => {
      void optional(out.promise)
      return Promise.resolve("without it")
    })
    await cache.ask()
    out.resolve(1)

    expect(await readsAgainAt(cache, 0)).toBe(true)
  })

  it("reads the part again on the next call and then keeps the answer", async () => {
    let fails = true
    const cache = counted(() => optional(fails ? down() : Promise.resolve(1)))
    await cache.ask()
    fails = false

    expect(await cache.ask()).toBe(1)
    expect(await readsAgainAt(cache, 0)).toBe(false)
  })

  it("keeps the whole one of two builds under way at once", async () => {
    const whole = counted(() => optional(tick().then(() => 1)))
    const partial = counted(() => optional(tick().then(down)))
    await Promise.all([whole.ask(), partial.ask()])

    expect(await readsAgainAt(whole, 0)).toBe(false)
    expect(await readsAgainAt(partial, 0)).toBe(true)
  })
})

describe("an answer misses no part", () => {
  it("where the engine answered that a resource is missing", async () => {
    const missing = () => Promise.reject(failure("http", 404, "InvalidRequestException"))
    const cache = counted(() => optional(missing()))
    await cache.ask()

    expect(await readsAgainAt(cache, 0)).toBe(false)
  })

  it("where it did without what only identifies something and says of no part that it fails", async () => {
    const diagram = counted(down, { ageless: true })
    const cache = counted(() => diagram.ask().catch(nothing))
    await cache.ask()

    expect(await readsAgainAt(cache, 0)).toBe(false)
  })

  it("where `keep` alone refused another cache's answer: it holds every part", async () => {
    const inner = counted(() => Promise.resolve(1), { keep: () => false })
    const outer = counted(() => inner.ask())
    await outer.ask()

    expect(await readsAgainAt(outer, 0)).toBe(false)
  })
})

describe("a failure a floor keeps is an answer", () => {
  class PastTheCap extends Error {}

  /** A floor that keeps `PastTheCap`, as `screenFloor` makes one, over `read`. */
  function keepingFailures<T>(read: () => Promise<T>) {
    const floor = counted<Outcome<T>>(
      () => outcomeOf(read, (error) => error instanceof PastTheCap),
      outcomeOptions<T>(BOUNDS),
    )
    return { ...floor, ask: () => floor.ask().then(answerOf) }
  }

  const pastTheCap = () => Promise.reject(new PastTheCap())

  it("kept, though the build left another read out as it failed", async () => {
    const floor = keepingFailures(() =>
      Promise.all([pastTheCap(), optional(deferred<number>().promise), optional(down())]),
    )
    await expect(floor.ask()).rejects.toThrow(PastTheCap)
    await expect(floor.ask()).rejects.toThrow(PastTheCap)

    expect(floor.builds()).toBe(1)
  })

  it.each<[string, (read: Promise<unknown>) => Promise<unknown>]>([
    ["itself", (read) => read.catch(nothing)],
    ["as an enrichment", (read) => optional(read)],
  ])("no part missing from a build that does without it %s, as old as it", async (_how, does) => {
    const floor = keepingFailures(pastTheCap)
    await expect(floor.ask()).rejects.toThrow(PastTheCap)
    clock = 600
    const outer = counted(() => does(floor.ask()))
    await outer.ask()

    expect(await readsAgainAt(outer, 999)).toBe(false)
    expect(await readsAgainAt(outer, 1000)).toBe(true)
  })
})

describe("a build whose caller was cancelled", () => {
  it.each<[string, (read: () => Promise<unknown>) => Promise<unknown>]>([
    ["an enrichment", (read) => optional(read())],
    ["another cache's read", (read) => counted(read).ask().catch(nothing)],
    [
      "the read of one that only identifies something",
      (read) => counted(read, { ageless: true }).ask().catch(nothing),
    ],
  ])("fails with it though it did without %s, and a joiner reads whole", async (_what, does) => {
    const out = deferred<number>()
    let first = true
    const cache = counted(() => {
      const read = first ? () => out.promise : () => Promise.resolve(1)
      first = false
      return does(read)
    })
    const gone = cache.ask()
    const joined = cache.ask()
    out.reject(failure("cancelled"))

    await expect(gone).rejects.toMatchObject({ kind: "cancelled" })
    expect(await joined).toBe(1)
    expect(await readsAgainAt(cache, 0)).toBe(false)
  })

  it("leaves no gap in another build that joined its read: that one reads again itself", async () => {
    const out = deferred<number>()
    const inner = cacheOf<number>()
    const owner = {}
    const gone = inner(owner, "a", () => out.promise)
    const outer = counted(() => inner(owner, "a", () => Promise.resolve(2)))
    const joined = outer.ask()
    out.reject(failure("cancelled"))

    await expect(gone).rejects.toMatchObject({ kind: "cancelled" })
    expect(await joined).toBe(2)
    expect(await readsAgainAt(outer, 0)).toBe(false)
  })

  it("fails with it though it failed in words of its own, and a joiner reads itself", async () => {
    const out = deferred<number>()
    const inner = cacheOf<number>()
    const reads = [() => out.promise, () => Promise.resolve(1)]
    const cache = counted(() =>
      inner({}, "a", reads.shift() ?? down).catch(() => {
        throw new Error("no diagram")
      }),
    )
    const gone = cache.ask()
    const joined = cache.ask()
    out.reject(failure("cancelled"))

    await expect(gone).rejects.toMatchObject({ kind: "cancelled" })
    expect(await joined).toBe(1)
  })
})

describe("another cache's read still out as a build answers without it", () => {
  /** A cache whose read is out until `answer`, and a build that gives up on it. */
  function givenUp() {
    const out = deferred<number>()
    const inner = counted(() => out.promise)
    const hasty = counted(() => {
      void inner.ask()
      return Promise.resolve("without it")
    })
    return { inner, hasty, answer: () => out.resolve(1) }
  }

  it("stays on its floor for the build that waits on it, which keeps its answer", async () => {
    const { inner, hasty, answer } = givenUp()
    const patient = counted(() => inner.ask())
    const waiting = patient.ask()
    await hasty.ask()
    answer()

    expect(await waiting).toBe(1)
    expect(await readsAgainAt(patient, 0)).toBe(false)
    expect(inner.builds()).toBe(1)
    expect(inner.peek()).toBe(1)
  })

  it("answers the next call of the build that gave up on it, no second read sent", async () => {
    const { inner, hasty, answer } = givenUp()
    await hasty.ask()
    expect(await readsAgainAt(hasty, 0)).toBe(true)
    answer()
    await tick()

    expect(inner.builds()).toBe(1)
    expect(inner.peek()).toBe(1)
  })
})

describe("the record of a build that answered", () => {
  it("holds nothing of the call that built it, though a cache keeps what it read", async () => {
    setFlagsFromString("--expose-gc")
    const gc = runInNewContext("gc") as () => void
    const diagram = counted(() => Promise.resolve("<xml/>"))
    const call = await (async () => {
      const part = { sharedSince: () => 0 }
      await counted(() => {
        BuildRecord.current()?.shares(() => part.sharedSince())
        return diagram.ask()
      }).ask()
      return new WeakRef(part)
    })()
    await tick()
    gc()

    expect(diagram.peek()).toBe("<xml/>")
    expect(call.deref()).toBeUndefined()
  })
})
