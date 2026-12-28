/**
 * The words of a floor (floor.ts), each as the floor it exists for needs it, by the public
 * interface alone; what holds without a word is floor.test.ts's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { edgeView, floor, type Reading } from "./floor.js"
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
import { createOwnerGate, dropAfterWrite } from "./per-engine.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 })
})

afterEach(() => {
  vi.useRealTimers()
})

const timed = ({ sentAt }: Reading) => Promise.resolve({ asOf: sentAt })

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
    const list = floor(async ({ sentAt }: Reading) => ({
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
})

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

  it("leaves no gap in an answer that does without it, as old as it", async () => {
    const { engine } = clusterOver()
    const { list } = listPastTheCap()
    await expect(list(engine)).rejects.toThrow(PastTheCap)
    at(20)
    const cut = floor(() => list(engine).catch(() => "cut"))

    expect(await cut(engine)).toBe("cut")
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
    const outer = floor(async ({ sentAt }: Reading) => ({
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
