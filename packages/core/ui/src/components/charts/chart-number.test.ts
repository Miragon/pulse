import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { setFormatLocale } from "../../format/index.js"
import type { ChartUnit } from "../../format/chart-types.js"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import { numberDigits, numberFormatOf, numberText, numberTickText } from "./chart-number.js"
import { niceTicks, tickText, valueText } from "./chart-values.js"

/**
 * A number of the page's own unit (`{ number: … }`): the table, the tooltip and the spoken words
 * write the same figure through the kit's `formatNumber` in the view's locale, the axis the same
 * unit in the digits its steps need, and a unit or a style a chart does not take throws.
 */

const NBSP = "\u00a0"
const EUR: ChartUnit = { number: { style: "currency", currency: "EUR" } }
const WHOLE_EUR: ChartUnit = {
  number: { style: "currency", currency: "EUR", maximumFractionDigits: 0 },
}
const KILOBYTES: ChartUnit = { number: { style: "unit", unit: "kilobyte" } }
const words = UI_MESSAGES.en

/** The labels an axis of `unit` writes over `span`. */
const axis = (span: { min: number; max: number }, unit: ChartUnit, intervals = 3) => {
  const ticks = niceTicks(span, unit, intervals)
  return ticks.map((tick) => tickText(tick, unit, ticks, "en"))
}

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-US" })
})

afterEach(() => {
  setFormatLocale(undefined)
})

describe("a value in the page's number", () => {
  it("is the same figure on screen and in words, in the view's locale", () => {
    expect(valueText(1250.5, EUR, words, "en")).toEqual({ shown: "€1,250.50", spoken: "€1,250.50" })
    expect(valueText(12.3456, KILOBYTES, words, "en").shown).toBe("12.346 kB")
    setFormatLocale({ language: "de", locale: "de-DE" })
    expect(valueText(1250.5, EUR, UI_MESSAGES.de, "de").shown).toBe(`1.250,50${NBSP}€`)
  })

  it("says a lower bound as at least and no value in words, never count unknown", () => {
    expect(valueText({ atLeast: 980 }, EUR, words, "en")).toEqual({
      shown: `≥${NBSP}€980.00`,
      spoken: "at least €980.00",
    })
    expect(valueText(null, EUR, words, "en")).toEqual({ shown: "—", spoken: "no value" })
    expect(valueText(undefined, KILOBYTES, words, "en")).toEqual({ shown: "—", spoken: "no value" })
    expect(valueText(Number.NaN, KILOBYTES, words, "en").spoken).toBe("no value")
    expect(valueText(null, EUR, UI_MESSAGES.de, "de").spoken).toBe("kein Wert")
  })

  it("writes a value below zero with its sign, one that rounds to none as none", () => {
    expect(valueText(-320, EUR, words, "en").shown).toBe("-€320.00")
    expect(valueText({ atLeast: -10 }, EUR, words, "en").spoken).toBe("at least -€10.00")
    expect(numberText(-0.004, { style: "currency", currency: "EUR" })).toBe("€0.00")
    expect(valueText(-0, EUR, words, "en").shown).toBe("€0.00")
    expect(numberText(-0.006, { style: "currency", currency: "EUR" })).toBe("-€0.01")
  })

  it("keeps the page's digits and display, else the style's own", () => {
    const speed = { style: "unit", unit: "kilometer-per-hour", unitDisplay: "long" } as const
    expect(numberText(12.34, { ...speed, maximumFractionDigits: 1 })).toBe(
      "12.3 kilometers per hour",
    )
    expect(numberText(1234.5, { style: "currency", currency: "JPY" })).toBe("¥1,235")
    expect(numberText(1234.5, {})).toBe("1,234.5")
    expect(numberDigits({ style: "currency", currency: "EUR" })).toBe(2)
    expect(numberDigits({ style: "currency", currency: "JPY" })).toBe(0)
    expect(numberDigits({ maximumFractionDigits: 1 })).toBe(1)
  })
})

describe("an axis of the page's number", () => {
  it("writes its ticks in the unit, whole where the steps are", () => {
    expect(axis({ min: -320, max: 4200 }, EUR)).toEqual([
      "-€2,000",
      "€0",
      "€2,000",
      "€4,000",
      "€6,000",
    ])
    expect(axis({ min: 0, max: 87 }, KILOBYTES)).toEqual(["0 kB", "50 kB", "100 kB"])
  })

  it("writes a fraction in the number's own digits where the steps need one", () => {
    expect(axis({ min: 0, max: 0.3 }, EUR)).toEqual(["€0.00", "€0.10", "€0.20", "€0.30"])
    expect(axis({ min: 0, max: 0.3 }, KILOBYTES)).toEqual(["0 kB", "0.1 kB", "0.2 kB", "0.3 kB"])
  })

  it("never steps finer than the page writes its number", () => {
    expect(niceTicks({ min: 0, max: 0.3 }, WHOLE_EUR, 3)).toEqual([0, 1])
    expect(niceTicks({ min: 0, max: 0.003 }, EUR, 3)).toEqual([0, 0.01])
    expect(axis({ min: 0, max: 2 }, WHOLE_EUR, 4)).toEqual(["€0", "€1", "€2"])
  })

  it("turns compact where it reaches ten thousand either way, as an axis of counts does", () => {
    expect(axis({ min: 0, max: 12_000 }, EUR)).toEqual(["€0", "€5k", "€10k", "€15k"])
    expect(axis({ min: -1_200_000, max: 0 }, EUR)).toEqual(["-€1.5M", "-€1M", "-€500k", "€0"])
    setFormatLocale({ language: "de", locale: "de-DE" })
    expect(numberTickText(1_500_000, { style: "currency", currency: "EUR" }, null)).toBe(
      `1,5${NBSP}Mio.${NBSP}€`,
    )
  })
})

describe("a German axis of the page's number", () => {
  const KILOGRAMS: ChartUnit = { number: { style: "unit", unit: "kilogram" } }
  /** The labels an axis of `unit` writes over `span` in German, ticks in a counts' axis' too. */
  const german = (span: { min: number; max: number }, unit: ChartUnit) => {
    const ticks = niceTicks(span, unit, 3)
    return ticks.map((tick) => tickText(tick, unit, ticks, "de"))
  }

  beforeEach(() => {
    setFormatLocale({ language: "de", locale: "de-DE" })
  })

  it("groups its thousands as the table and an axis of counts do, in full below a million", () => {
    expect(german({ min: 0, max: 12_000 }, "count")).toEqual(["0", "5.000", "10.000", "15.000"])
    expect(german({ min: 0, max: 12_000 }, EUR)).toEqual([
      `0${NBSP}€`,
      `5.000${NBSP}€`,
      `10.000${NBSP}€`,
      `15.000${NBSP}€`,
    ])
    expect(valueText(5000, EUR, UI_MESSAGES.de, "de").shown).toBe(`5.000,00${NBSP}€`)
    expect(german({ min: -12_000, max: 0 }, EUR)).toEqual([
      `-15.000${NBSP}€`,
      `-10.000${NBSP}€`,
      `-5.000${NBSP}€`,
      `0${NBSP}€`,
    ])
    expect(german({ min: 0, max: 9_999 }, KILOGRAMS)).toEqual(["0 kg", "5.000 kg", "10.000 kg"])
    expect(german({ min: 0, max: 1_200_000 }, EUR)).toEqual([
      `0${NBSP}€`,
      `500.000${NBSP}€`,
      `1${NBSP}Mio.${NBSP}€`,
      `1,5${NBSP}Mio.${NBSP}€`,
    ])
  })
})

describe("a unit a chart does not take", () => {
  it("throws for Intl's percent style, naming the units and styles it takes", () => {
    const percent = { number: { style: "percent" } } as unknown as ChartUnit
    expect(() => valueText(0.5, percent, words, "en")).toThrow(
      'A chart\'s unit is "count", "duration", "percent" or { number } in the style "decimal", "currency" or "unit", never {"number":{"style":"percent"}}.',
    )
    expect(() => niceTicks({ min: 0, max: 1 }, percent, 3)).toThrow(RangeError)
    expect(numberFormatOf({ number: { style: undefined } })).toEqual({ style: undefined })
    expect(numberFormatOf({ number: {} })).toEqual({})
  })

  it("throws for a unit that is none of the four, never writes it as another", () => {
    for (const unit of ["euro", { currency: "EUR" }, { number: null }, null]) {
      expect(() => numberFormatOf(unit), JSON.stringify(unit)).toThrow(RangeError)
    }
    const euro = "euro" as unknown as ChartUnit
    expect(() => valueText(12, euro, words, "en")).toThrow(/never "euro"/)
    expect(() => tickText(12, euro, [0, 12], "en")).toThrow(RangeError)
    expect(() => niceTicks({ min: 0, max: 12 }, euro, 3)).toThrow(RangeError)
  })

  it("lets Intl refuse a currency or a unit it does not know", () => {
    expect(() => numberText(1, { style: "currency" })).toThrow(TypeError)
    expect(() => numberText(1, { style: "currency", currency: "EURO" })).toThrow(RangeError)
    expect(() => numberText(1, { style: "unit", unit: "km" })).toThrow(RangeError)
  })
})
