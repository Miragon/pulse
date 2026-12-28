/**
 * What floor.ts refuses to compile (`pnpm typecheck` holds it): arguments no key holds whole
 * without `by`, an answer that names its time below its top alone, a dialect a read does not take.
 */

import { describe, expect, expectTypeOf, it } from "vitest"
import type { C7Runtime } from "@miragon/pulse-c7-core/runtime"
import { DefinitionId, type IncidentFilter, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { type Camunda7, floor, type FloorReading, type Reading, view } from "./floor.js"
import type { ResolvedContractEngine, RuntimeEngine } from "./resolve-engine.js"

type Of<Args> = (reading: Reading, args: Args) => Promise<number>
const read = () => Promise.resolve(1)

class Range {
  constructor(readonly from: number) {}
  length(): number {
    return this.from
  }
}

describe("a floor's arguments", () => {
  it("are plain data, a branded id and a filter of the contract among them", () => {
    floor<number>(read)
    floor(read as Of<string>)
    floor(read as Of<DefinitionId>)
    floor(read as Of<readonly string[]>)
    floor(read as Of<{ filter: IncidentFilter; limit?: number; tenant: string | null }>)
    floor(read as Of<{ at: "a" | "b"; deep: { list: { n: number }[] } }>, { ageless: true })
    expect(DefinitionId("a")).toBe("a")
  })

  it("compile as anything else only with what identifies the answer", () => {
    interface Checked {
      readonly id: string
      readonly before?: () => void
    }
    // @ts-expect-error a function is no part of a key
    floor(read as Of<Checked>)
    // @ts-expect-error nor is another word its key
    floor(read as Of<Checked>, { ageless: true })
    // @ts-expect-error a class instance
    floor(read as Of<Range>)
    // @ts-expect-error a class instance within
    floor(read as Of<{ range: Range }>)
    // @ts-expect-error a Map, whose key would be {}
    floor(read as Of<Map<string, string>>)
    // @ts-expect-error a Set in a list
    floor(read as Of<Set<string>[]>)
    // @ts-expect-error a Date
    floor(read as Of<{ since: Date }>)
    // @ts-expect-error what may be any of them
    floor(read as Of<unknown>)
    // @ts-expect-error `by` names no function either
    floor(read as Of<Checked>, { by: ({ before }) => before })

    floor(read as Of<Checked>, { by: ({ id }) => id })
    floor(read as Of<Map<string, string>>, { by: (map) => [...map.keys()] })
    view(read as Of<Checked>)
  })

  it("are left out only where a read takes none", () => {
    const [none, some] = [floor<number>(read), floor(read as Of<{ id: string }>)]
    expectTypeOf(none).toBeCallableWith({} as RuntimeEngine)
    expectTypeOf(some).toBeCallableWith({} as RuntimeEngine, { id: "a" })
    // @ts-expect-error the arguments are missing
    void (() => some({} as RuntimeEngine))
    // @ts-expect-error there are none to give
    void (() => none({} as RuntimeEngine, { id: "a" }))
  })
})

describe("the time an answer names", () => {
  it("stands at its top, where it is held to the oldest read", () => {
    const inner = { asOf: new Date(), n: 1 }
    floor(({ sentAt }) => Promise.resolve({ asOf: sentAt, inner }))
    floor(({ sentAt }) => Promise.resolve({ rows: [{ asOf: sentAt }] }))
    view(() => Promise.resolve({ fetchedAt: new Date().toISOString() }))
    // @ts-expect-error below the top alone it would stay younger than its reads
    floor(({ sentAt }) => Promise.resolve({ inner: { asOf: sentAt } }))
    // @ts-expect-error for a view alike, however deep
    view(() => Promise.resolve({ a: { b: { fetchedAt: new Date().toISOString() } } }))
  })

  it("is a date or its text, in each form of the answer that names one", () => {
    type Timed = { asOf: Date } | { fetchedAt: string; rows: number[] }
    const read = <T>(): Promise<T> => Promise.reject(new Error("never read"))
    floor(() => read<{ asOf: Date } | null>())
    floor(() => read<Timed | undefined | string>())
    view(() => read<{ asOf: string | null; fetchedAt?: Date; n: number }>())
    // @ts-expect-error epoch milliseconds are no time a floor moves back
    floor(({ sentAt }) => Promise.resolve({ asOf: sentAt.getTime() }))
    // @ts-expect-error nor is one within what names it
    floor(({ sentAt }) => Promise.resolve({ asOf: { at: sentAt } }))
    // @ts-expect-error one form of the answer names its time below its top alone
    floor(() => read<{ asOf: Date } | { inner: { asOf: Date } }>())
  })

  it("is no instant a view knows before it reads", () => {
    const listed = ({ sentAt }: FloorReading) => Promise.resolve({ asOf: sentAt })
    floor(listed)
    // @ts-expect-error it may wait on a floor first, so its own requests leave later
    view(listed)
  })
})

describe("what a read reads through", () => {
  it("is its engine's runtime", () => {
    expectTypeOf<Reading<Camunda7>["runtime"]>().toEqualTypeOf<C7Runtime>()
    expectTypeOf<Reading<ResolvedContractEngine>["runtime"]>().toEqualTypeOf<ProcessRuntime>()
    expectTypeOf<Reading["runtime"]>().toEqualTypeOf<ProcessRuntime>()
  })

  it("is refused an engine it does not take", () => {
    const ofC7 = floor<number, undefined, Camunda7>(read)
    // @ts-expect-error a cluster has no Camunda 7 client
    void (() => ofC7({} as ResolvedContractEngine))
  })
})
