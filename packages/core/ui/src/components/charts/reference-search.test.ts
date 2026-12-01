import { describe, expect, it } from "vitest"
import { choosePlaces, SEARCH_BUDGET } from "./reference-search.js"

/**
 * The choice of each reference's place, on its own: a place for every one wherever such a choice
 * exists, whatever order the lists come in, the most constrained first; else as many as it finds
 * a way for, a list left out barring none of the others' places; one after another where the
 * search runs out of its budget, within a bounded number of checks. Where the words of a chart
 * go: `reference-layout.test.ts`.
 */

/** Places that clash where a pair of them is named in `pairs`, either way round. */
const clashOf = (pairs: readonly string[]) => (a: string, b: string) =>
  a === b || pairs.includes(`${a} ${b}`) || pairs.includes(`${b} ${a}`)

describe("choosePlaces", () => {
  it("finds a place for every list where one exists, whatever order the lists come in", () => {
    // `a` takes its best place first only where `b`, which has no other, keeps its own.
    const clash = clashOf([])
    expect(choosePlaces([["x", "y"], ["x"]], { clash })).toEqual(["y", "x"])
    expect(choosePlaces([["x"], ["x", "y"]], { clash })).toEqual(["x", "y"])
  })

  it("leaves a place that would leave a later list none, and tries the next", () => {
    // a1 leaves b and c one place each, and those two clash: only a2 lets all three in.
    const clash = clashOf(["a1 b1", "a1 c1", "b2 c2"])
    const places = [
      ["a1", "a2"],
      ["b1", "b2"],
      ["c1", "c2"],
    ]
    expect(choosePlaces(places, { clash })).toEqual(["a2", "b1", "c1"])
    // Out of budget at once: one after another, the first of a tie taking its best place left.
    expect(choosePlaces(places, { clash, budget: 0 })).toEqual(["a1", "b2", undefined])
  })

  it("where none places them all, leaves out as few as it can, the latest first", () => {
    // `a` and `b` want one place, `c` has another: `b`, the later of the two, goes.
    const clash = clashOf([])
    expect(choosePlaces([["x"], ["x"], ["x", "y"]], { clash })).toEqual(["x", undefined, "y"])
    // A list without places gets none, and holds no other back.
    expect(choosePlaces([[], ["x"]], { clash })).toEqual([undefined, "x"])
  })

  it("never takes a place barred by a list that places anything, and frees one left out", () => {
    // Each of b's places runs across the lines of a and c, and a's across b's: leaving out c, the
    // latest, leaves a no place, and with b left out a and c both find one.
    const barred: Record<string, number[]> = { a1: [1], b1: [0, 2], b2: [0, 2] }
    const places = [["a1"], ["b1", "b2"], ["c1"]]
    const barredBy = (place: string) => barred[place] ?? []
    expect(choosePlaces(places, { clash: clashOf([]), barredBy })).toEqual(["a1", undefined, "c1"])
    // Out of budget at once: every list's line bars the others' places, so a and b keep none.
    expect(choosePlaces(places, { clash: clashOf([]), barredBy, budget: 0 })).toEqual([
      undefined,
      undefined,
      "c1",
    ])
  })

  it("makes a bounded number of checks however many lists clash", () => {
    // Nine lists sharing eight places: no choice places all nine, and a search that tried every
    // way to place eight of them would try 362,880 ways.
    let checks = 0
    const slots = Array.from({ length: 8 }, (_, i) => String(i))
    const chosen = choosePlaces(
      Array.from({ length: 9 }, () => slots),
      {
        clash: (a, b) => {
          checks += 1
          return a === b
        },
      },
    )
    expect(chosen.filter((place) => place !== undefined)).toHaveLength(8)
    // The search's budget, run out, a list's places past it, and a step after another per list.
    expect(checks).toBeGreaterThan(SEARCH_BUDGET)
    expect(checks).toBeLessThanOrEqual(SEARCH_BUDGET + 8 + 9 * 9 * 8)
  })
})
