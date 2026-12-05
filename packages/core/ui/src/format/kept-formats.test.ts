import { afterEach, describe, expect, it, vi } from "vitest"
import {
  formatCompactCount,
  formatCount,
  formatDuration,
  formatNumber,
  formatPercent,
  setFormatLocale,
} from "./index.js"
import { KEPT, keptValue } from "./kept.js"
import { countIn, fractionDigitsOf } from "./numbers.js"

/**
 * The number formatters keep their `Intl.NumberFormat`s by locale tag and options
 * (`numberFormat`): a year's calendar or a chart's table writes hundreds of numbers a render, and
 * building a formatter took 20 to 25 % of a year's render. Each test writes in tags of its own,
 * since the formatters stay kept from one test to the next. A locale switch between two renders:
 * `src/lib/count-words.test.tsx`.
 */

afterEach(() => {
  vi.restoreAllMocks()
  setFormatLocale(undefined)
})

/** 730 counts, a year's calendar's figures and its table's words. */
const YEAR = Array.from({ length: 730 }, (_, i) => i * 37)

describe("the kept number formatters", () => {
  it("write a year's counts with one formatter for each locale and notation", () => {
    setFormatLocale({ language: "en", locale: "en-GB" })
    const built = vi.spyOn(Intl, "NumberFormat")
    const counts = YEAR.map((n) => formatCount(n))
    expect([counts[1], counts[729]]).toEqual(["37", "26,973"])
    expect(built).toHaveBeenCalledTimes(1)
    // Below a thousand the compact count writes in full, with the same formatter; from it compact.
    const compact = YEAR.map((n) => formatCompactCount(n))
    expect([compact[1], compact[729]]).toEqual(["37", "27k"])
    expect(built.mock.calls).toEqual([
      ["en-GB", undefined],
      ["en-GB", { notation: "compact", maximumFractionDigits: 1 }],
    ])
  })

  it("write a chart's durations, shares and numbers of its own with one formatter each", () => {
    setFormatLocale({ language: "en", locale: "en-IE" })
    const built = vi.spyOn(Intl, "NumberFormat")
    const euros = { style: "currency", currency: "EUR" } as const
    for (const n of YEAR) {
      formatDuration(n * 1000)
      formatPercent(n / 10)
      formatNumber(n, { ...euros })
    }
    expect([formatDuration(3_723_000), formatPercent(12.5), formatNumber(4, euros)]).toEqual([
      "1h 2m",
      "12.5%",
      "€4.00",
    ])
    expect(built).toHaveBeenCalledTimes(3)
  })

  it("keep the runtime's own locale (`undefined`) apart from English", () => {
    const built = vi.spyOn(Intl, "NumberFormat")
    for (const tag of ["en-AU", undefined, "en-AU", undefined]) countIn(1234, tag)
    expect(built.mock.calls).toEqual([
      ["en-AU", undefined],
      [undefined, undefined],
    ])
  })

  it(`keep at most ${String(KEPT)}, the oldest dropped first`, () => {
    const built = vi.spyOn(Intl, "NumberFormat")
    const tags = Array.from({ length: KEPT + 1 }, (_, i) => `en-x-kept${String(i)}`)
    for (const tag of tags) countIn(1, tag)
    expect(built).toHaveBeenCalledTimes(KEPT + 1)
    // The latest are kept: writing in them again builds none.
    for (const tag of tags.slice(1)) countIn(1, tag)
    expect(built).toHaveBeenCalledTimes(KEPT + 1)
    // The first went as the last came in, and is built again.
    countIn(1, tags[0])
    expect(built).toHaveBeenCalledTimes(KEPT + 2)
  })

  it("refuse a number Intl refuses, though JSON writes it as an option kept before", () => {
    setFormatLocale({ language: "en", locale: "en-CA" })
    // Intl reads `null` as 0 digits and refuses `NaN`; JSON writes both `null`.
    expect(formatNumber(1.5, { maximumFractionDigits: null as unknown as number })).toBe("2")
    expect(() => formatNumber(1.5, { maximumFractionDigits: Number.NaN })).toThrow(RangeError)
  })

  it("refuse a text Intl refuses, though it reads as a number JSON cannot write", () => {
    setFormatLocale({ language: "en", locale: "en-ZA" })
    const grouping = (value: unknown) => ({ useGrouping: value }) as Intl.NumberFormatOptions
    // Intl reads `NaN` as no grouping and refuses any text but its own words.
    expect(formatNumber(12345, grouping(Number.NaN))).toBe("12345")
    expect(() => formatNumber(12345, grouping("\u0000NaN"))).toThrow(RangeError)
  })

  // A page without a build passes what no type stops. JSON writes `null` as it writes `undefined`,
  // an `Intl.Locale` and a value with a `toString` of its own as `{}`, and drops what an object
  // inherits.
  it("refuse a `null` Intl refuses, though JSON writes it as the `undefined` kept before", () => {
    setFormatLocale({ language: "en", locale: "en-NZ" })
    const untyped = (value: unknown) => value as undefined
    expect(formatNumber(1234)).toBe("1,234")
    expect(() => formatNumber(1234, untyped(null))).toThrow(TypeError)
    expect(countIn(1234, undefined)).toContain("234")
    expect(() => countIn(1234, untyped(null))).toThrow(TypeError)
  })

  it("write in each `Intl.Locale`, never in the one kept before", () => {
    const locale = (tag: string) => new Intl.Locale(tag) as unknown as string
    expect([countIn(1234.5, locale("de-DE")), countIn(1234.5, locale("en-US"))]).toEqual([
      "1.234,5",
      "1,234.5",
    ])
  })

  it("write with the options an object inherits or writes, never with ones kept before", () => {
    setFormatLocale({ language: "en", locale: "en-SG" })
    const inherited = Object.create({ style: "percent" }) as Intl.NumberFormatOptions
    expect([formatNumber(0.5, {}), formatNumber(0.5, inherited)]).toEqual(["0.5", "50%"])
    const written = (style: string) =>
      ({ style: { toString: () => style } }) as unknown as Intl.NumberFormatOptions
    expect([formatNumber(0.5, written("decimal")), formatNumber(0.5, written("percent"))]).toEqual([
      "0.5",
      "50%",
    ])
    // Built anew on each call, as `Intl` reads them; a plain object's options are kept.
    const built = vi.spyOn(Intl, "NumberFormat")
    for (const n of [0.25, 0.5]) formatNumber(n, inherited)
    for (const n of [0.25, 0.5]) formatNumber(n, { style: "percent" })
    expect(built).toHaveBeenCalledTimes(3)
  })

  it("write with an option an object holds but does not enumerate, never with ones kept before", () => {
    setFormatLocale({ language: "en", locale: "en-MY" })
    // JSON writes only what an object enumerates; `Intl` reads every option it holds.
    const hidden = Object.defineProperty({}, "style", {
      value: "percent",
    }) as Intl.NumberFormatOptions
    expect([formatNumber(0.5, {}), formatNumber(0.5, hidden)]).toEqual(["0.5", "50%"])
    expect([fractionDigitsOf({}), fractionDigitsOf(hidden)]).toEqual([3, 0])
  })
})

describe("keptValue", () => {
  it(`holds a map to ${String(KEPT)} values, the oldest dropped first`, () => {
    const kept = new Map<string, number>()
    const make = vi.fn((n: number) => n * 2)
    for (let n = 0; n <= KEPT; n += 1) expect(keptValue(kept, String(n), () => make(n))).toBe(n * 2)
    expect(kept.size).toBe(KEPT)
    expect([...kept.keys()][0]).toBe("1")
    expect(keptValue(kept, "5", () => make(-1))).toBe(10)
    expect(make).toHaveBeenCalledTimes(KEPT + 1)
  })
})
