/**
 * The words of a floor (floor.ts), each as the floor it exists for needs it, by the public
 * interface alone; what holds without a word is floor.test.ts's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { edgeView, enrichment, floor, type FloorReading, type Reading, view } from "./floor.js"
import {
  as,
  at,
  camunda7,
  clusterOver,
  deferred,
  instant,
  keepsAt,
  refused,
  T0,
} from "./floor.test-support.js"
import { createOwnerCache, createOwnerGate, dropAfterWrite } from "./per-engine.js"
import type { ResolvedContractEngine } from "./resolve-engine.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

const timed = ({ sentAt }: FloorReading) => Promise.resolve({ asOf: sentAt })

it("outlivesWrites keeps its answer through a write on its engine, its 30 s alone", async () => {
  const { engine } = clusterOver()
  const kept = floor(timed, { outlivesWrites: true })
  await kept(engine)
  dropAfterWrite(engine.backend)

  expect(keepsAt(kept, engine, 29.999)).toBe(true)
  expect(keepsAt(kept, engine, 30)).toBe(false)
})

describe("ageless", () => {
  it("makes nothing built on it older, asked or peeked at", async () => {
    const { engine } = clusterOver()
    const named = floor(() => Promise.resolve("pulse-order"), { ageless: true })
    const list = floor(async ({ sentAt }: FloorReading) => ({
      of: await named(engine),
      peeked: named.peek(engine),
      asOf: sentAt,
    }))
    await named(engine)
    at(20)

    expect(await list(engine)).toEqual({
      of: "pulse-order",
      peeked: "pulse-order",
      asOf: instant(20),
    })
    expect(keepsAt(list, engine, 49.999)).toBe(true)
    expect(keepsAt(named, engine, 50)).toBe(false)
  })

  it("leaves it to the enrichment that shows what it reads to say that it failed", async () => {
    const { engine } = clusterOver()
    const named = floor(() => refused(500), { ageless: true })
    const without = floor(() => named(engine).catch(() => "unnamed"))
    const shown = floor(() => enrichment(named(engine)))
    await Promise.all([without(engine), shown(engine)])

    expect([without.peek(engine), shown.peek(engine)]).toEqual(["unnamed", undefined])
  })
})

type Ask = (engine: ResolvedContractEngine) => Promise<string>

describe("keepsFailure", () => {
  class PastTheCap extends Error {}
  const pastTheCap = (error: unknown) => error instanceof PastTheCap

  /** A floor of a list past its cap, and how often it was read. */
  function listPastTheCap() {
    const read = vi.fn(() => Promise.reject<string>(new PastTheCap()))
    return { read, list: floor<string>(read, { keepsFailure: pastTheCap }) }
  }

  it("keeps that failure as an answer, which no peek gives, until a write", async () => {
    const { engine } = clusterOver()
    const { read, list } = listPastTheCap()
    await expect(list(engine)).rejects.toThrow(PastTheCap)
    at(29.999)
    await expect(list(engine)).rejects.toThrow(PastTheCap)
    expect(list.peek(engine)).toBeUndefined()
    expect(read).toHaveBeenCalledTimes(1)

    dropAfterWrite(engine.backend)
    await expect(list(engine)).rejects.toThrow(PastTheCap)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it.each<[string, (list: ReturnType<typeof listPastTheCap>["list"]) => Ask]>([
    ["asked itself", (list) => list],
    ["below a view", (list) => view(({ engine }: Reading) => list(engine))],
    ["below what a feed answers", (list) => (engine) => edgeView(() => list(engine))],
    ["below a floor that keeps no failure", (list) => floor(({ engine }: Reading) => list(engine))],
    [
      "below a cache",
      (list) => {
        const cache = createOwnerCache<string>({ maxEntries: 1, maxCallers: 1 })
        return (engine) => cache(engine.backend, "a", () => list(engine))
      },
    ],
  ])("leaves no gap in an answer that does without it %s, as old as it", async (_how, over) => {
    const { engine } = clusterOver()
    const { list } = listPastTheCap()
    await expect(list(engine)).rejects.toThrow(PastTheCap)
    at(20)
    const ask = over(list)
    const cut = floor(async ({ sentAt }: FloorReading) => {
      await ask(engine).catch(() => "cut")
      return { asOf: sentAt }
    })

    expect(await cut(engine)).toEqual({ asOf: instant(0) })
    expect(keepsAt(cut, engine, 29.999)).toBe(true)
    expect(keepsAt(cut, engine, 30)).toBe(false)
  })

  it("keeps no other", async () => {
    const { engine } = clusterOver()
    const read = vi.fn(() => refused(500))
    const list = floor<string>(read, { keepsFailure: pastTheCap })
    await expect(list(engine)).rejects.toMatchObject({ httpStatus: 500 })
    await expect(list(engine)).rejects.toMatchObject({ httpStatus: 500 })

    expect(read).toHaveBeenCalledTimes(2)
  })
})

it("by names what identifies an answer whose arguments hold more", async () => {
  const { engine } = clusterOver()
  const scan = floor(
    (_: Reading, { filter, before }: { filter: string; before: () => void }) => {
      before()
      return Promise.resolve(filter)
    },
    { by: ({ filter }) => filter },
  )
  const before = vi.fn()
  await scan(engine, { filter: "a", before })
  await scan(engine, { filter: "a", before: () => void before() })
  expect(before).toHaveBeenCalledTimes(1)

  await scan(engine, { filter: "b", before })
  expect(before).toHaveBeenCalledTimes(2)
})

it("needs by, at the latest as it is first asked, where a class no key holds stands in its arguments", async () => {
  class Hidden {
    readonly #from: number
    constructor(from: number) {
      this.#from = from
    }
    get from(): number {
      return this.#from
    }
  }
  const { engine } = clusterOver()
  const read = (_: Reading, { from }: Hidden) => Promise.resolve(from)
  const [mute, named] = [floor(read), floor(read, { by: ({ from }) => from })]

  await expect(mute(engine, new Hidden(1))).rejects.toThrow(/names `by`/)
  expect(await named(engine, new Hidden(1))).toBe(1)
  expect(await named(engine, new Hidden(2))).toBe(2)
})

describe("serves", () => {
  /** Numbers up to the now they were read at, which serve a range that begins before it. */
  const numbers = () => {
    const read = vi.fn(timed)
    const serves = ({ asOf }: { asOf: Date }, { from }: { from: number }) =>
      asOf.getTime() >= T0 + from * 1000
    return {
      read,
      stats: floor<{ asOf: Date }, { from: number }>(read, { by: () => "stats", serves }),
    }
  }

  it("lets an answer go that does not, and tells the build that asked of its own alone", async () => {
    const { engine } = clusterOver()
    const { read, stats } = numbers()
    await stats(engine, { from: -10 })
    at(20)
    expect(stats.peek(engine, { from: -10 })).toEqual({ asOf: instant(0) })
    expect(stats.peek(engine, { from: 5 })).toBeUndefined()
    const outer = floor(async ({ sentAt }: FloorReading) => ({
      of: (await stats(engine, { from: 5 })).asOf.getTime(),
      asOf: sentAt,
    }))

    // Neither the time nor the 30 s of the answer it did not take.
    expect(await outer(engine)).toEqual({ of: T0 + 20_000, asOf: instant(20) })
    expect(keepsAt(outer, engine, 49.999)).toBe(true)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("asks no more of a read of its own", async () => {
    const { engine } = clusterOver()
    const { read, stats } = numbers()

    expect(await stats(engine, { from: 60 })).toEqual({ asOf: instant(0) })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("asks it of an answer that was out as the call joined it", async () => {
    const { engine } = clusterOver()
    const { read, stats } = numbers()
    const [early, late] = [stats(engine, { from: 0 }), stats(engine, { from: 5 })]
    await Promise.all([early, late])

    expect(read).toHaveBeenCalledTimes(2)
  })
})

describe("turn", () => {
  /** A list that waits its turn behind a read the test lets go at 40 s, and its engine. */
  function waiting() {
    const gate = createOwnerGate()
    const { engine } = clusterOver()
    const before = deferred()
    const running = gate(engine.backend, () => before.promise)
    const read = vi.fn(timed)
    const list = floor(read, { turn: () => gate })
    const turnComes = async () => {
      at(40)
      before.resolve()
      await running
    }
    return { engine, read, list, turnComes }
  }

  it("makes an answer as old as its turn, also where a feed answers with it", async () => {
    const { engine, list, turnComes } = waiting()
    const feed = edgeView(async () => ({ ...(await list(engine)), n: 1 }))
    await turnComes()

    expect(await feed).toEqual({ asOf: instant(40), n: 1 })
    expect(keepsAt(list, engine, 69.999)).toBe(true)
    expect(keepsAt(list, engine, 70)).toBe(false)
  })

  it("answers every call that asks while it waits, however long", async () => {
    const { engine, read, list, turnComes } = waiting()
    const first = list(engine)
    at(35)
    const joined = list(engine)
    await turnComes()
    await Promise.all([first, joined])

    expect(read).toHaveBeenCalledTimes(1)
  })

  it("ages what it reads from no later than its turn: an older answer it took, a slow read", async () => {
    const { engine } = clusterOver()
    const gate = createOwnerGate()
    const [before, slow] = [deferred(), deferred()]
    const running = gate(engine.backend, () => before.promise)
    const inner = floor(timed)
    const turn = () => gate
    const over = floor(async ({ engine }: Reading) => ({ ...(await inner(engine)) }), { turn })
    const long = floor(() => slow.promise.then(() => 1), { turn })
    const [first, second] = [over(engine), long(engine)]
    at(30)
    await inner(engine)
    at(40)
    before.resolve()
    await running

    expect(await first).toEqual({ asOf: instant(30) })
    expect(keepsAt(over, engine, 59.999)).toBe(true)
    expect(keepsAt(over, engine, 60)).toBe(false)
    at(70)
    slow.resolve()
    expect(await second).toBe(1)
    expect(long.peek(engine)).toBeUndefined()
  })

  it("is a view's too: a later page waits behind a first page, and is as old as its turn", async () => {
    const { engine } = clusterOver()
    const gate = createOwnerGate()
    const out = { 1: deferred(), 2: deferred() }
    const began: number[] = []
    const read = async (_: Reading, { page }: { page: 1 | 2 }) => {
      began.push(page)
      const asOf = new Date()
      await out[page].promise
      return { page, asOf }
    }
    const turn = () => gate
    const [list, laterPage] = [floor(read, { turn }), view(read, { turn })]
    const pages = Promise.all([list(engine, { page: 1 }), laterPage(engine, { page: 2 })])
    const settled = () => new Promise((resolve) => setTimeout(resolve, 0))
    await settled()
    expect(began).toEqual([1])
    at(40)
    out[1].resolve()
    await settled()
    expect(began).toEqual([1, 2])
    at(45)
    out[2].resolve()

    expect(await pages).toEqual([
      { page: 1, asOf: instant(0) },
      { page: 2, asOf: instant(40) },
    ])
  })

  it("is taken by the arguments that need one alone", async () => {
    const gate = createOwnerGate()
    const { engine } = clusterOver()
    void gate(engine.backend, () => deferred().promise)
    const list = floor((_: Reading, args: { by?: string }) => Promise.resolve(args.by ?? "all"), {
      turn: ({ by }) => (by === undefined ? undefined : gate),
    })
    void list(engine, { by: "variable" })

    expect(await list(engine, {})).toBe("all")
  })
})

it("lasts keeps an answer that long", async () => {
  const { engine } = clusterOver()
  const throughput = floor(timed, { lasts: 3_600_000 })
  await throughput(engine)

  expect(keepsAt(throughput, engine, 3599)).toBe(true)
  expect(keepsAt(throughput, engine, 3600)).toBe(false)
})

describe("holds", () => {
  const one = (_: Reading<ReturnType<typeof camunda7>>, id: number) => Promise.resolve(id)

  it.each([
    [undefined, 8, 32],
    [{ answers: 2, callers: 3 }, 2, 3],
  ])("%j bounds the answers of a caller and the callers", async (holds, answers, callers) => {
    const engine = camunda7()
    const kept = floor(one, { holds })
    const ids = Array.from({ length: answers + 1 }, (_, id) => id)
    for (const id of ids) await as("ada", () => kept(engine, id))
    const ofAda = () =>
      as("ada", () => Promise.resolve(ids.filter((id) => kept.peek(engine, id) !== undefined)))
    expect(await ofAda()).toEqual(ids.slice(1))

    for (let user = 0; user < callers; user += 1) await as(`${user}`, () => kept(engine, 1))
    expect(await ofAda()).toEqual([])
  })

  it("gives a cluster's callers the whole bound together", async () => {
    const { engine } = clusterOver()
    const kept = floor((_: Reading, id: number) => Promise.resolve(id), {
      holds: { answers: 2, callers: 2 },
    })
    for (let id = 0; id < 5; id += 1) await kept(engine, id)

    expect([0, 1, 2, 3, 4].filter((id) => kept.peek(engine, id) !== undefined)).toEqual([
      1, 2, 3, 4,
    ])
  })
})
