import { describe, expect, test } from "vitest"
import { ScopeWalk } from "../../src/mapping/scope-walk.js"

const MOST_PAGES = 20
const OLDEST_READ = "100000"
const PAST_DOUBLES = "9007199254740993"
const BELOW_IT = "9007199254740992"

const older = (count: number, from = 10) =>
  Array.from({ length: count }, (_, index) => String(from + index))

describe("the scopes a walk in key order seeks", () => {
  test.each([
    ["no key", []],
    ["one key", older(1)],
    ["as many keys as the walk has pages at most", older(MOST_PAGES)],
  ])("are none for %s below the oldest step read, which are read by key", (_, keys) => {
    expect(ScopeWalk.sought(keys, OLDEST_READ)).toEqual([])
  })

  test("are every key below the oldest step read where they outnumber the walk's pages", () => {
    const keys = older(MOST_PAGES + 1)

    expect(ScopeWalk.sought(keys, OLDEST_READ)).toEqual(keys)
  })

  test("count a key named twice once", () => {
    const keys = [...older(MOST_PAGES), "10"]

    expect(ScopeWalk.sought(keys, OLDEST_READ)).toEqual([])
    expect(ScopeWalk.sought([...older(MOST_PAGES + 1), "10"], OLDEST_READ)).toEqual(
      older(MOST_PAGES + 1),
    )
  })

  test("count no key at or above the oldest step read, nor a value that is no key", () => {
    const keys = [...older(MOST_PAGES), OLDEST_READ, "100001", "x", ""]

    expect(ScopeWalk.sought(keys, OLDEST_READ)).toEqual([])
    expect(ScopeWalk.sought(["1", ...keys], OLDEST_READ)).toEqual(["1", ...older(MOST_PAGES)])
  })

  test("order the keys as numbers, past the doubles too", () => {
    const keys = [...older(MOST_PAGES, 1), BELOW_IT, PAST_DOUBLES]

    expect(ScopeWalk.sought(keys, PAST_DOUBLES)).toEqual([...older(MOST_PAGES, 1), BELOW_IT])
    expect(ScopeWalk.sought(keys, BELOW_IT)).toEqual([])
  })
})
