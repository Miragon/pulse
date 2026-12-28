/**
 * What a floor, a view and an enrichment hold of every answer (floor.ts), by the public interface
 * alone: how long and for whom an answer is kept, that it is as old as its oldest read, in every
 * order a read may meet another floor's answer (read now, joined, kept by a call long over, peeked
 * at, below a view), and that one with a part missing is kept for no one, whoever caught the
 * failure. The words are floor.words.test.ts's, the runtime floor.runtime.test.ts's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createC8Connection } from "./c8-connection.js"
import { createEngineConnection } from "./engine-connection.js"
import {
  type Camunda7,
  edgeView,
  enrichment,
  floor,
  type FloorReading,
  type Reading,
  view,
} from "./floor.js"
import {
  as,
  at,
  CANCELLED,
  camunda7,
  clusterOver,
  deferred,
  instant,
  keepsAt,
  missing,
  refused,
  T0,
} from "./floor.test-support.js"
import { createOwnerCache, dropAfterWrite, engineClientKey } from "./per-engine.js"
import { partOf } from "./runtime-parts.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

type Args = string | number | null | undefined | readonly (string | null | undefined)[]

/** An answer that names when it was read. */
const timed = ({ sentAt }: FloorReading) => Promise.resolve({ asOf: sentAt })

describe("a floor keeps an answer", () => {
  it("30 s from its read, by its arguments in any order of their fields", async () => {
    const read = vi.fn((_: Reading, args: { a: number; b?: string }) => Promise.resolve(args.a))
    const kept = floor(read)
    const { engine } = clusterOver()
    await kept(engine, { a: 1, b: "x" })
    at(29.999)
    expect(await kept(engine, { b: "x", a: 1 })).toBe(1)
    expect(read).toHaveBeenCalledTimes(1)

    await kept(engine, { a: 1 })
    await kept(engine, { a: 1, b: undefined })
    expect(read).toHaveBeenCalledTimes(2)
    at(30)
    await kept(engine, { a: 1, b: "x" })
    expect(read).toHaveBeenCalledTimes(3)
  })

  it.each<[string, readonly Args[]]>([
    ["none and null", [undefined, null, "null", "undefined"]],
    ["a list's", [["k", null], ["k", undefined], ["k"], ["k", "null"]]],
    ["numbers", [NaN, Infinity, -Infinity, null, 0, "0"]],
  ])("apart from that of any other argument: %s", async (_what, all) => {
    const read = vi.fn((_: Reading, args: Args) => Promise.resolve(args))
    const kept = floor(read)
    const { engine } = clusterOver()
    for (const args of [...all, ...all]) expect(await kept(engine, args)).toEqual(args)

    expect(read).toHaveBeenCalledTimes(all.length)
  })

  it("per caller and token on Camunda 7, for every caller of a cluster", async () => {
    const [ofC7, ofC8] = [vi.fn(() => Promise.resolve(1)), vi.fn(() => Promise.resolve(1))]
    const c7Floor = floor<number, undefined, Camunda7>(ofC7)
    const c8Floor = floor<number>(ofC8)
    const c7 = camunda7()
    const { engine: c8 } = clusterOver()
    for (const [user, token] of [["ada"], ["ada"], ["ada", "renewed"], ["bob"]] as const) {
      await as(user, () => Promise.all([c7Floor(c7), c8Floor(c8)]), token)
    }

    expect(ofC7).toHaveBeenCalledTimes(3)
    expect(ofC8).toHaveBeenCalledTimes(1)
  })

  it("for a cluster's other callers while it is out too, and as a peek finds it", async () => {
    const out = deferred<number>()
    const read = vi.fn(() => out.promise)
    const kept = floor<number>(read)
    const { engine } = clusterOver()
    const both = Promise.all([as("ada", () => kept(engine)), as("bob", () => kept(engine))])
    out.resolve(1)

    expect(await both).toEqual([1, 1])
    expect(await as("cid", () => Promise.resolve(kept.peek(engine)))).toBe(1)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("per engine, and shares a read that is out", async () => {
    const out = deferred<number>()
    const read = vi.fn(() => out.promise)
    const kept = floor<number>(read)
    const { engine } = clusterOver()
    const both = Promise.all([kept(engine), kept(engine)])
    expect(kept.peek(engine)).toBeUndefined()
    out.resolve(1)
    expect(await both).toEqual([1, 1])
    await kept(clusterOver().engine)

    expect(read).toHaveBeenCalledTimes(2)
  })

  it("for no call that asks once its read is out 30 s, unlike one that waits a turn", async () => {
    const read = vi.fn(() => Promise.resolve(1))
    const out = deferred<number>()
    read.mockReturnValueOnce(out.promise)
    const kept = floor<number>(read)
    const { engine } = clusterOver()
    const slow = kept(engine)
    at(30)
    expect(await kept(engine)).toBe(1)
    out.resolve(2)

    expect(await slow).toBe(2)
    expect(kept.peek(engine)).toBe(1)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("until a write on its engine, for every caller", async () => {
    const read = vi.fn(() => Promise.resolve(1))
    const kept = floor<number, undefined, Camunda7>(read)
    const engine = camunda7()
    const ask = () => Promise.all([as("ada", () => kept(engine)), as("bob", () => kept(engine))])
    await ask()
    dropAfterWrite(engineClientKey(camunda7().client))
    await ask()
    expect(read).toHaveBeenCalledTimes(2)

    dropAfterWrite(engineClientKey(engine.client))
    await ask()
    expect(read).toHaveBeenCalledTimes(4)
  })

  it("for no one where a write came while it was read", async () => {
    const out = deferred<number>()
    const kept = floor<number>(() => out.promise)
    const { engine } = clusterOver()
    const first = kept(engine)
    dropAfterWrite(engine.backend)
    out.resolve(1)

    expect(await first).toBe(1)
    expect(kept.peek(engine)).toBeUndefined()
  })
})

describe("an answer is as old as the oldest read it stands on", () => {
  const { engine } = clusterOver()
  /** A floor asked at 0 s, and one over it, asked at 20 s, that took its answer by `take`. */
  function over(take: (inner: ReturnType<typeof innerFloor>) => Promise<unknown>) {
    const inner = innerFloor()
    const outer = floor(async ({ sentAt }: FloorReading) => {
      await take(inner)
      return { rows: 1, asOf: sentAt, last: true }
    })
    return { inner, outer }
  }
  const innerFloor = () => floor(timed)

  it.each<[string, (inner: ReturnType<typeof innerFloor>) => Promise<unknown>]>([
    ["kept by a call long over", (inner) => inner(engine)],
    ["peeked at", (inner) => Promise.resolve(inner.peek(engine))],
    ["below a view", (inner) => view(() => inner(engine))(engine)],
    ["below another floor", (inner) => floor(() => inner(engine))(engine)],
    ["below what a feed answers", (inner) => edgeView(() => inner(engine))],
  ])("another floor's %s", async (_order, take) => {
    const { inner, outer } = over(take)
    await inner(engine)
    at(20)

    expect(await outer(engine)).toEqual({ rows: 1, asOf: instant(0), last: true })
    expect(keepsAt(outer, engine, 29.999)).toBe(true)
    expect(keepsAt(outer, engine, 30)).toBe(false)
  })

  it("another floor's read that was out as it asked", async () => {
    const out = deferred()
    const inner = floor(async (reading: FloorReading) => {
      await out.promise
      return timed(reading)
    })
    const outer = floor(async ({ sentAt }: FloorReading) => {
      await inner(engine)
      return { asOf: sentAt }
    })
    const first = inner(engine)
    at(10)
    const joining = outer(engine)
    at(20)
    out.resolve()
    await first

    expect(await joining).toEqual({ asOf: instant(0) })
    expect(keepsAt(outer, engine, 30)).toBe(false)
  })

  it("its own start, though it answered later", async () => {
    const kept = floor<{ fetchedAt: string }>(() => {
      at(10)
      return Promise.resolve({ fetchedAt: new Date().toISOString() })
    })

    expect(await kept(engine)).toEqual({ fetchedAt: instant(0).toISOString() })
    expect(keepsAt(kept, engine, 30)).toBe(false)
  })
})

describe("the time an answer names", () => {
  const { engine } = clusterOver()

  /** What a feed answers with `answer`, built over a read of 0 s at 20 s. */
  async function shown<T>(answer: () => T): Promise<T> {
    const inner = floor(timed)
    at(0)
    await inner(engine)
    at(20)
    return edgeView(async () => {
      await inner(engine)
      return answer()
    })
  }

  it("moves back in its place and its form, alone", async () => {
    const answer = () => ({
      engine: "c8",
      asOf: new Date(),
      fetchedAt: new Date().toISOString(),
      n: 1,
    })
    const time = instant(0).toISOString()

    expect(JSON.stringify(await shown(answer))).toBe(
      `{"engine":"c8","asOf":"${time}","fetchedAt":"${time}","n":1}`,
    )
  })

  it.each<[string, unknown]>([
    ["names none", { rows: [] }],
    ["names an older one", { asOf: instant(-5).toISOString() }],
    ["names one below its top", { list: { asOf: instant(20).toISOString() } }],
    ["names no time there", { asOf: null, fetchedAt: "never" }],
    ["is a list", [{ asOf: instant(20) }]],
    ["is a text", "<xml/>"],
    ["is none", null],
    ["is left out", undefined],
  ])("leaves an answer that %s as it is", async (_what, answer) => {
    expect(await shown(() => answer)).toBe(answer)
  })

  it("moves back in an answer that is more than data, whose methods it keeps", async () => {
    class Counted {
      readonly asOf = new Date()
      constructor(readonly rows: readonly number[]) {}
      total(): number {
        return this.rows.length
      }
    }
    const counted = await shown(() => new Counted([1, 2]))

    expect([counted.asOf, counted.total()]).toEqual([instant(0), 2])
  })

  it.each<[string, () => () => Promise<unknown>]>([
    [
      "Camunda 7 client",
      () => {
        const client = createEngineConnection(
          { id: "e", baseUrl: "http://engine.test/engine-rest" },
          { type: "none" },
        )
        return () => client.get({ url: "/version" })
      },
    ],
    [
      "cluster's wire",
      () => {
        const connection = createC8Connection(
          { id: "e", baseUrl: "http://cluster.test" },
          { type: "none" },
        )
        return () => connection.transport().get("/topology")
      },
    ],
  ])("is no later than a request it sent through the %s alone", async (_wire, connect) => {
    const fetched = vi.fn(() => {
      at(25)
      return Promise.resolve(Response.json({ version: "7.24.0" }))
    })
    vi.stubGlobal("fetch", fetched)
    const send = connect()
    at(20)
    const after = floor(timed)
    const answer = await edgeView(async () => {
      await send()
      return after(engine)
    })

    expect(fetched).toHaveBeenCalledTimes(1)
    expect(answer).toEqual({ asOf: instant(20) })
  })

  it("is the same in every call a floor answers, the call that read it among them", async () => {
    const inner = floor(timed)
    const feed = () =>
      edgeView(async () => {
        const { asOf } = await inner(engine)
        return { asOf, n: 1 }
      })
    at(20)
    const first = await feed()
    at(25)

    expect(await feed()).toEqual(first)
  })

  it("moves once where a cache keeps it below its top, so each call it answers gets the same", async () => {
    const cache = createOwnerCache<{ value: { asOf: Date } }>({ maxEntries: 1, maxCallers: 1 })
    const read = () => {
      at(10)
      return Promise.resolve({ value: { asOf: new Date() } })
    }
    const feed = () => edgeView(async () => (await cache(engine, "a", read)).value)
    const first = await feed()

    expect(first).toEqual({ asOf: instant(0) })
    expect(await feed()).toBe(first)
  })
})

describe("an answer that misses a part is kept for no one", () => {
  it.each<[string, (reading: Reading) => Promise<unknown>]>([
    ["an enrichment failed", () => enrichment(refused(500))],
    ["the engine refused a part for good", () => enrichment(refused(403))],
    [
      "a read of the contract failed under a catch",
      ({ runtime }) => runtime.listDefinitions().catch(() => null),
    ],
    [
      "a read of the call's runtime failed under a catch, a part taken for it",
      ({ engine }) =>
        partOf(engine)
          .listDefinitions()
          .catch(() => null),
    ],
    [
      "another floor failed under a catch",
      ({ engine }) => floor(() => refused(500))(engine).catch(() => null),
    ],
    [
      "a view failed under a catch",
      ({ engine }) => view(() => refused(500))(engine).catch(() => null),
    ],
    ["a floor it asked misses one", ({ engine }) => floor(() => enrichment(refused(500)))(engine)],
    ["a view it opened misses one", ({ engine }) => view(() => enrichment(refused(500)))(engine)],
    [
      "a read of the contract was still out",
      ({ runtime }) => Promise.race([runtime.describeEngine(), Promise.resolve(null)]),
    ],
    [
      "another floor was still out",
      ({ engine }) =>
        Promise.race([floor(() => deferred().promise)(engine), Promise.resolve(null)]),
    ],
  ])("where %s", async (_why, read) => {
    const { engine } = clusterOver({
      listDefinitions: () => refused(500),
      describeEngine: () => deferred<never>().promise,
    })
    const outer = floor(async (reading: Reading) => ({ part: await read(reading) }))

    expect(await outer(engine)).toEqual({ part: null })
    expect(outer.peek(engine)).toBeUndefined()
  })

  it("nor a failure, a lasting one included", async () => {
    const read = vi.fn(() => refused(403))
    const kept = floor<number>(read)
    const { engine } = clusterOver()
    await expect(kept(engine)).rejects.toMatchObject({ httpStatus: 403 })
    await expect(kept(engine)).rejects.toMatchObject({ httpStatus: 403 })

    expect(read).toHaveBeenCalledTimes(2)
  })

  it("but is whole where the engine answered that a resource is missing", async () => {
    const { engine } = clusterOver({ getIncident: () => missing() })
    const kept = floor(async ({ runtime }: Reading) => ({
      caught: await runtime.getIncident("x" as never).catch(() => null),
      enriched: await enrichment(missing()),
    }))
    await kept(engine)

    expect(kept.peek(engine)).toEqual({ caught: null, enriched: null })
  })
})

describe("a call that was cancelled", () => {
  it.each<[string, (read: Promise<number>, reading: Reading) => Promise<unknown>]>([
    ["an enrichment", (read) => enrichment(read).catch(() => null)],
    ["another floor's read", (read, { engine }) => floor(() => read)(engine).catch(() => null)],
    ["a view's read", (read, { engine }) => view(() => read)(engine).catch(() => null)],
  ])("fails though it did without %s, and one that joined it reads itself", async (_what, does) => {
    const { engine } = clusterOver()
    const out = deferred<number>()
    const reads = [out.promise, Promise.resolve(1)]
    const kept = floor((reading: Reading) => does(reads.shift() ?? refused(500), reading))
    const gone = kept(engine)
    const joined = kept(engine)
    out.reject(CANCELLED)

    await expect(gone).rejects.toBe(CANCELLED)
    expect(await joined).toBe(1)
    expect(kept.peek(engine)).toBe(1)
  })

  it("fails its own enrichment, never as a part missing", async () => {
    await expect(enrichment(Promise.reject(CANCELLED))).rejects.toBe(CANCELLED)
  })
})
