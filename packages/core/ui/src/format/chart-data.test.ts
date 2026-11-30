import { describe, expect, it } from "vitest"
import { chartPointsOf, chartValueOf } from "./index.js"

/**
 * A chart's data from rows the kit did not shape: a value is a `Count` the charts draw as it is,
 * and whatever a source does not know (or sends in a shape the kit does not read) is unknown,
 * never the 0 that `Number(null)` makes of it.
 */
describe("chartValueOf", () => {
  it("passes a finite number as it is, zero and a negative included", () => {
    expect([chartValueOf(12), chartValueOf(0), chartValueOf(-3.5)]).toEqual([12, 0, -3.5])
  })

  it("passes a lower bound of a finite number as a lower bound, and nothing else of the object", () => {
    expect(chartValueOf({ atLeast: 2000 })).toStrictEqual({ atLeast: 2000 })
    expect(chartValueOf({ atLeast: 0, note: "capped" })).toStrictEqual({ atLeast: 0 })
  })

  it('reads a negative zero as 0, alone and as a lower bound, so no count reads "-0"', () => {
    const zero: unknown = JSON.parse("-0.0")
    expect(Object.is(zero, -0)).toBe(true)
    expect(Object.is(chartValueOf(zero), 0)).toBe(true)
    const bound = chartValueOf({ atLeast: -0 }) as { atLeast: number }
    expect(Object.is(bound.atLeast, 0)).toBe(true)
  })

  it("reads null and a missing value as unknown, never as Number(null)'s 0", () => {
    expect(Number(null)).toBe(0)
    expect(chartValueOf(null)).toBeNull()
    expect(chartValueOf(undefined)).toBeNull()
    const day: { started?: number } = {}
    expect(chartValueOf(day.started)).toBeNull()
  })

  it("reads a number that is no figure as unknown: NaN and both infinities", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(chartValueOf(value), String(value)).toBeNull()
    }
  })

  it('never parses text: "12", "" and " 7 " are unknown, as are booleans', () => {
    for (const value of ["12", "", " 7 ", "≥ 5", true, false]) {
      expect(chartValueOf(value), JSON.stringify(value)).toBeNull()
    }
  })

  it("reads an object of another shape, a lower bound that is no figure and an array as unknown", () => {
    for (const value of [
      {},
      { atLeast: "5" },
      { atLeast: null },
      { atLeast: Number.NaN },
      { atLeast: Number.POSITIVE_INFINITY },
      { atMost: 5 },
      [5],
      new Date(0),
    ]) {
      expect(chartValueOf(value), JSON.stringify(value)).toBeNull()
    }
  })
})

describe("chartPointsOf", () => {
  interface Day {
    start: string
    started?: unknown
    ended?: unknown
  }

  const DAYS: Day[] = [
    { start: "2026-11-28", started: 4, ended: { atLeast: 2 } },
    { start: "2026-11-29", started: null, ended: "7" },
    { start: "2026-11-30" },
  ]

  it("makes one point per row in the rows' order, each value through chartValueOf", () => {
    const points = chartPointsOf(DAYS, {
      key: (day) => day.start,
      label: (day) => day.start.slice(5),
      values: (day) => ({ started: day.started, ended: day.ended }),
    })
    expect(points).toStrictEqual([
      { key: "2026-11-28", label: "11-28", values: { started: 4, ended: { atLeast: 2 } } },
      { key: "2026-11-29", label: "11-29", values: { started: null, ended: null } },
      { key: "2026-11-30", label: "11-30", values: { started: null, ended: null } },
    ])
  })

  it("gives each reader the row's index, and a point a description only where one is given", () => {
    const points = chartPointsOf(["a", "b"], {
      key: (row, index) => `${row}${String(index)}`,
      label: (_, index) => `#${String(index + 1)}`,
      description: (row, index) => (index === 0 ? `Row ${row}` : undefined),
      values: (_, index) => ({ n: index * 10 }),
    })
    expect(points).toStrictEqual([
      { key: "a0", label: "#1", description: "Row a", values: { n: 0 } },
      { key: "b1", label: "#2", values: { n: 10 } },
    ])
    expect("description" in (points[1] ?? {})).toBe(false)
  })

  it("keeps a point's description off where the rows have no reader for it", () => {
    const [point] = chartPointsOf([1], { key: String, label: String, values: () => ({}) })
    expect(point).toStrictEqual({ key: "1", label: "1", values: {} })
  })

  it("makes no point of no row", () => {
    expect(
      chartPointsOf([], { key: String, label: String, values: () => ({ n: 1 }) }),
    ).toStrictEqual([])
  })
})
