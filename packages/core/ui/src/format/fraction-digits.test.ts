import { afterEach, describe, expect, it } from "vitest"
import { fractionDigitsOf } from "./numbers.js"
import { setFormatLocale } from "./locale.js"

/** The digits `formatNumber` writes with a set of options: a chart's axis steps no finer. */

afterEach(() => {
  setFormatLocale(undefined)
})

describe("fractionDigitsOf", () => {
  it("is the options' own, else their style's", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(fractionDigitsOf({ maximumFractionDigits: 1 })).toBe(1)
    expect(fractionDigitsOf({})).toBe(3)
    expect(fractionDigitsOf({ style: "currency", currency: "EUR" })).toBe(2)
    expect(fractionDigitsOf({ style: "currency", currency: "JPY" })).toBe(0)
    expect(fractionDigitsOf({ style: "unit", unit: "kilobyte" })).toBe(3)
  })

  it("is none where the options count significant digits instead", () => {
    expect(fractionDigitsOf({ maximumSignificantDigits: 3 })).toBe(0)
  })
})
