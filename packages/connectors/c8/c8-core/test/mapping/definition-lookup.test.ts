import { describe, expect, test } from "vitest"
import { DefinitionLookup, type VersionAsked } from "../../src/mapping/definition-lookup.js"
import { MOST_KEYS } from "../../src/rest/index.js"

const BY_KEY = 8
const nothingKnown = () => false

const asked = (count: number, processOf: (index: number) => string = () => "order") =>
  Array.from({ length: count }, (_, index) => ({
    key: String(100 + index),
    bpmnProcessId: processOf(index),
  }))

const keysOf = (rows: readonly VersionAsked[]) => rows.map(({ key }) => key)

describe("the lookup of the versions a page of incidents names", () => {
  test("asks for nothing where the page names none", () => {
    expect(DefinitionLookup.of([], nothingKnown, BY_KEY)).toEqual({ keys: [], searched: [] })
  })

  test("reads one version by its key", () => {
    expect(DefinitionLookup.of(asked(1), nothingKnown, BY_KEY)).toEqual({
      keys: ["100"],
      searched: [],
    })
  })

  test("names each version once, in the order its rows come", () => {
    const rows = [...asked(2), { key: "100", bpmnProcessId: "order" }, ...asked(1)]

    expect(DefinitionLookup.of(rows, nothingKnown, BY_KEY)).toEqual({
      keys: ["100", "101"],
      searched: [],
    })
  })

  test("reads as many versions by their keys as are read at once, one more by their processes", () => {
    const eight = asked(BY_KEY, (index) => `p${String(index % 3)}`)
    const nine = asked(BY_KEY + 1, (index) => `p${String(index % 3)}`)

    expect(DefinitionLookup.of(eight, nothingKnown, BY_KEY)).toEqual({
      keys: keysOf(eight),
      searched: [],
    })
    expect(DefinitionLookup.of(nine, nothingKnown, BY_KEY)).toEqual({
      keys: keysOf(nine),
      searched: [{ processes: ["p0", "p1", "p2"], keys: keysOf(nine) }],
    })
  })

  test("counts only the versions it does not know, and searches only their processes", () => {
    const rows = [{ key: "99", bpmnProcessId: "known" }, ...asked(BY_KEY)]
    const known = (key: string) => key === "99"

    expect(DefinitionLookup.of(rows, known, BY_KEY)).toEqual({
      keys: ["99", ...keysOf(asked(BY_KEY))],
      searched: [],
    })
    expect(
      DefinitionLookup.of([...rows, ...asked(BY_KEY + 1).slice(BY_KEY)], known, BY_KEY),
    ).toEqual({
      keys: ["99", ...keysOf(asked(BY_KEY + 1))],
      searched: [{ processes: ["order"], keys: keysOf(asked(BY_KEY + 1)) }],
    })
  })

  test("searches a single version where none is read by its key", () => {
    expect(DefinitionLookup.of(asked(1), nothingKnown, 0)).toEqual({
      keys: ["100"],
      searched: [{ processes: ["order"], keys: ["100"] }],
    })
  })

  test("searches as many processes as one search lists in one, one more in a second", () => {
    const whole = asked(MOST_KEYS, (index) => `p${String(index)}`)
    const past = asked(MOST_KEYS + 1, (index) => `p${String(index)}`)

    const one = DefinitionLookup.of(whole, nothingKnown, BY_KEY).searched
    const two = DefinitionLookup.of(past, nothingKnown, BY_KEY).searched

    expect(one.map(({ processes, keys }) => [processes.length, keys.length])).toEqual([
      [MOST_KEYS, MOST_KEYS],
    ])
    expect(two.map(({ processes, keys }) => [processes.length, keys.length])).toEqual([
      [MOST_KEYS, MOST_KEYS],
      [1, 1],
    ])
    expect(two[0]?.processes[0]).toBe("p0")
    expect(two[1]).toEqual({
      processes: [`p${String(MOST_KEYS)}`],
      keys: [String(100 + MOST_KEYS)],
    })
  })

  test("puts each version into the search of its process", () => {
    const rows = [
      ...asked(MOST_KEYS + 1, (index) => `p${String(index)}`),
      { key: "late", bpmnProcessId: "p0" },
      { key: "later", bpmnProcessId: `p${String(MOST_KEYS)}` },
    ]

    const [first, second] = DefinitionLookup.of(rows, nothingKnown, BY_KEY).searched

    expect(first?.keys.at(-1)).toBe("late")
    expect(first?.keys).toHaveLength(MOST_KEYS + 1)
    expect(second?.keys).toEqual([String(100 + MOST_KEYS), "later"])
  })
})
