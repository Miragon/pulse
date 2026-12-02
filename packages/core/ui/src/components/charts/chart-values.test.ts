import { afterEach, describe, expect, it } from "vitest"
import { setFormatLocale } from "../../format/index.js"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import {
  boundOf,
  durationShown,
  niceTicks,
  percentText,
  spanOf,
  tickText,
  valueText,
} from "./chart-values.js"

const NBSP = " "

/** The span of values from zero up to `max`, as counts give it. */
const upTo = (max: number) => ({ min: 0, max })

afterEach(() => {
  setFormatLocale(undefined)
})

describe("niceTicks", () => {
  it("runs from zero in round steps up to the first tick at or above the top value", () => {
    expect(niceTicks(upTo(87), "count", 3)).toEqual([0, 50, 100])
    expect(niceTicks(upTo(120), "count", 3)).toEqual([0, 50, 100, 150])
    expect(niceTicks(upTo(9), "count", 4)).toEqual([0, 5, 10])
    expect(niceTicks(upTo(4321), "count", 4)).toEqual([0, 2000, 4000, 6000])
  })

  it("counts in whole steps and keeps one step where nothing is above zero", () => {
    expect(niceTicks(upTo(3), "count", 5)).toEqual([0, 1, 2, 3])
    expect(niceTicks(upTo(0), "count", 3)).toEqual([0, 1])
    expect(niceTicks(upTo(Number.NaN), "count", 3)).toEqual([0, 1])
  })

  it("steps durations in whole units and shares in round percentages", () => {
    expect(niceTicks(upTo(150_000), "duration", 3)).toEqual([0, 60_000, 120_000, 180_000])
    expect(niceTicks(upTo(2 * 3_600_000 + 1), "duration", 3)).toEqual([
      0, 3_600_000, 7_200_000, 10_800_000,
    ])
    expect(niceTicks(upTo(1.3), "percent", 3)).toEqual([0, 0.5, 1, 1.5])
    expect(niceTicks(upTo(0.3), "percent", 3)).toEqual([0, 0.1, 0.2, 0.3])
  })

  it("never lets a value run past the top tick", () => {
    for (const max of [1, 7, 13, 99, 101, 999, 12_345, 9_999_999]) {
      const ticks = niceTicks(upTo(max), "count", 3)
      expect(ticks.at(-1), String(max)).toBeGreaterThanOrEqual(max)
      expect(ticks.length, String(max)).toBeLessThanOrEqual(7)
    }
  })

  it("spans values below zero in the same round steps, zero always among the ticks", () => {
    expect(niceTicks({ min: -25, max: 40 }, "count", 3)).toEqual([-50, 0, 50])
    expect(niceTicks({ min: -30, max: 0 }, "count", 3)).toEqual([-30, -20, -10, 0])
    expect(niceTicks({ min: -0.3, max: 0.1 }, "percent", 4)).toEqual([-0.3, -0.2, -0.1, 0, 0.1])
    expect(niceTicks({ min: -90_000, max: 30_000 }, "duration", 3)).toEqual([
      -120_000, -60_000, 0, 60_000,
    ])
    expect(niceTicks({ min: Number.NaN, max: 4 }, "count", 4)).toEqual([0, 1, 2, 3, 4])
  })

  it("never lets a value run past an end tick, either way, nor leaves zero out", () => {
    for (const [min, max] of [
      [-1, 1],
      [-7, 13],
      [-99, 3],
      [-12_345, 999],
      [-9_999_999, 0],
      [-0.07, 0.12],
    ] as const) {
      const ticks = niceTicks({ min, max }, "count", 3)
      expect(ticks[0], `${String(min)}..${String(max)}`).toBeLessThanOrEqual(min)
      expect(ticks.at(-1), `${String(min)}..${String(max)}`).toBeGreaterThanOrEqual(max)
      expect(ticks, `${String(min)}..${String(max)}`).toContain(0)
      expect(ticks.length, `${String(min)}..${String(max)}`).toBeLessThanOrEqual(7)
      // Never a "-0" tick: zero is the one zero.
      expect(ticks.some((tick) => Object.is(tick, -0))).toBe(false)
    }
  })
})

describe("spanOf", () => {
  it("covers every value drawn and zero, a lower bound by its bound, an unknown not at all", () => {
    expect(spanOf([3, { atLeast: 9 }, null, 4])).toEqual({ min: 0, max: 9 })
    expect(spanOf([null, undefined])).toEqual({ min: 0, max: 0 })
    expect(spanOf([-4, { atLeast: -12 }, Number.NaN, 2])).toEqual({ min: -12, max: 2 })
    expect(spanOf([-3, -8])).toEqual({ min: -8, max: 0 })
    expect(Object.is(spanOf([-0]).min, 0)).toBe(true)
  })
})

describe("a value in words and on screen", () => {
  const words = UI_MESSAGES.en

  it("draws an exact count and a lower bound's bound, nothing for no value", () => {
    expect(boundOf(12)).toBe(12)
    expect(boundOf({ atLeast: 2000 })).toBe(2000)
    expect(boundOf(null)).toBeNull()
    expect(boundOf(undefined)).toBeNull()
    expect(boundOf(Number.NaN)).toBeNull()
    expect(boundOf({ atLeast: -20 })).toBe(-20)
  })

  it("says a count as TabCount does, in the kit's locale", () => {
    expect(valueText(1234, "count", words, "en")).toEqual({ shown: "1,234", spoken: "1,234" })
    expect(valueText({ atLeast: 2000 }, "count", words, "en")).toEqual({
      shown: `≥${NBSP}2,000`,
      spoken: "at least 2,000",
    })
    expect(valueText(null, "count", words, "en")).toEqual({ shown: "—", spoken: "count unknown" })
    expect(valueText(1234, "count", UI_MESSAGES.de, "de").shown).toBe("1.234")
  })

  it("says a duration and a share through their formatters, no value in words", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(valueText(187_000, "duration", words, "en")).toEqual({
      shown: "3m 7s",
      spoken: "3m 7s",
    })
    expect(valueText({ atLeast: 60_000 }, "duration", words, "en")).toEqual({
      shown: `≥${NBSP}1m 0s`,
      spoken: "at least 1m 0s",
    })
    expect(valueText(null, "duration", words, "en")).toEqual({ shown: "—", spoken: "no value" })
    expect(valueText(37.5, "percent", words, "en").shown).toBe("37.5%")
    expect(valueText(null, "percent", UI_MESSAGES.de, "de").spoken).toBe("kein Wert")
  })

  it("never says a share that is not zero as 0 %, on screen or in words", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(valueText(0.03, "percent", words, "en")).toEqual({ shown: "0.03%", spoken: "0.03%" })
    expect(valueText(0.04, "percent", words, "en").shown).toBe("0.04%")
    expect(valueText({ atLeast: 0.002 }, "percent", words, "en")).toEqual({
      shown: `≥${NBSP}0.002%`,
      spoken: "at least 0.002%",
    })
    expect(valueText(0, "percent", words, "en").shown).toBe("0%")
  })

  it("reads a negative zero as 0 in every unit, never -0 or at least -0", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(valueText(-0, "count", words, "en")).toEqual({ shown: "0", spoken: "0" })
    expect(valueText({ atLeast: -0 }, "count", words, "en")).toEqual({
      shown: `≥${NBSP}0`,
      spoken: "at least 0",
    })
    expect(valueText(-0, "percent", words, "en")).toEqual({ shown: "0%", spoken: "0%" })
    expect(valueText({ atLeast: -0 }, "percent", words, "en").spoken).toBe("at least 0%")
  })
})

describe("percentText", () => {
  it("adds the digits that keep a part from reading as none or as all, no more", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(percentText(37.5, 1)).toBe("37.5%")
    expect(percentText(42, 0)).toBe("42%")
    expect(percentText(0.0333, 1)).toBe("0.03%")
    expect(percentText(0.0004, 1)).toBe("0.0004%")
    expect(percentText(99.9667, 0)).toBe("99.97%")
    expect(percentText(99.96, 1)).toBe("99.96%")
    expect(percentText(0, 1)).toBe("0%")
    expect(percentText(100, 0)).toBe("100%")
  })

  it("never reads a loss short of the whole as all of it, nor a small one as none", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(percentText(-99.97, 1)).toBe("-99.97%")
    expect(percentText(-99.9667, 0)).toBe("-99.97%")
    expect(percentText(-0.0333, 1)).toBe("-0.03%")
    expect(percentText(-100, 0)).toBe("-100%")
    expect(percentText(-37.5, 1)).toBe("-37.5%")
  })
})

describe("tickText", () => {
  it("writes counts in full under ten thousand and compact on an axis that reaches it", () => {
    expect(tickText(5000, "count", [0, 5000, 10_000], "en")).toBe("5k")
    expect(tickText(5000, "count", [0, 2500, 5000, 7500], "en")).toBe("5,000")
  })

  it("writes ticks below zero with their sign, compact where the axis reaches ten thousand down", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(tickText(-5000, "count", [-10_000, -5000, 0, 5000], "en")).toBe("-5k")
    expect(tickText(-2500, "count", [-5000, -2500, 0], "en")).toBe("-2,500")
    expect(tickText(-0.5, "percent", [-1, -0.5, 0], "en")).toBe("-0.5%")
    expect(tickText(-60_000, "duration", [-60_000, 0, 60_000], "en")).toBe("-1m 0s")
    expect(tickText(0, "duration", [-60_000, 0], "en")).toBe("0")
  })

  it("writes a negative duration with the minus sign of the formatters' locale", () => {
    setFormatLocale({ language: "de", locale: "de-DE" })
    expect(valueText(-187_000, "duration", UI_MESSAGES.de, "de").shown).toBe("-3 Min. 7 s")
    setFormatLocale({ language: "en", locale: "sv-SE" })
    expect(valueText(-420, "duration", UI_MESSAGES.en, "en").shown).toBe("−420ms")
    // A difference that rounds to no time reads as none, never as "-0ms".
    expect(valueText(-0.4, "duration", UI_MESSAGES.en, "en").shown).toBe("0ms")
  })

  it("writes a share with a decimal only where the steps are below a whole percent", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    expect(tickText(0.5, "percent", [0, 0.5, 1], "en")).toBe("0.5%")
    expect(tickText(50, "percent", [0, 25, 50], "en")).toBe("50%")
    expect(tickText(120_000, "duration", [0, 60_000, 120_000], "en")).toBe("2m 0s")
  })

  it.each([0.07, 0.12, 0.03, 0.003])(
    "labels every tick apart on a percent axis that peaks at %s, below a whole percent",
    (peak) => {
      setFormatLocale({ language: "en", locale: "en-US" })
      for (const intervals of [2, 3, 4, 5]) {
        const ticks = niceTicks(upTo(peak), "percent", intervals)
        const labels = ticks.map((tick) => tickText(tick, "percent", ticks, "en"))
        expect(new Set(labels).size, labels.join(" ")).toBe(labels.length)
        expect(labels.slice(1), labels.join(" ")).not.toContain("0%")
      }
    },
  )

  it("writes the step's digits on a percent axis below 1 %", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    const ticks = niceTicks(upTo(0.07), "percent", 2)
    expect(ticks.map((tick) => tickText(tick, "percent", ticks, "en"))).toEqual([
      "0%",
      "0.05%",
      "0.1%",
    ])
  })
})

describe("durationShown", () => {
  const shown = (ms: number) => valueText(ms, "duration", UI_MESSAGES.en, "en").shown
  /** Around each step the kit's duration form changes its units at, either way, and between. */
  const AROUND = [1, 999, 1000, 1500, 59_999, 60_000, 3_599_999, 3_600_000, 86_399_999, 86_400_000]
  const VALUES = AROUND.flatMap((n) => [n - 0.6, n - 0.4, n, n + 0.4, n + 0.5, n + 777.7])
    .concat([0, -0.4, -0.5, 1.5, 2 * 86_400_000 + 5_400_000])
    .flatMap((n) => [n, -n])

  it("says the milliseconds a duration's figure says, whole in its units toward zero", () => {
    expect([1700, -1700, 1999.6, 999.6, 0.4, -0.4].map(durationShown)).toEqual([
      1000, -1000, 2000, 1000, 0, 0,
    ])
    expect(durationShown(90 * 60_000 + 59_999)).toBe(90 * 60_000)
    expect(durationShown(-(2 * 86_400_000 + 5_400_000))).toBe(-(2 * 86_400_000 + 3_600_000))
  })

  it.each([
    ["en", "en-US"],
    ["de", "de-DE"],
  ] as const)(
    "reads as the value it stands for, the least such in size, in %s",
    (language, locale) => {
      setFormatLocale({ language, locale })
      for (const ms of VALUES) {
        const n = durationShown(ms)
        expect(shown(n), String(ms)).toBe(shown(ms))
        expect(durationShown(n), String(ms)).toBe(n)
        // A millisecond nearer zero reads otherwise: the figure says no more than it stands for.
        if (n !== 0) expect(shown(n - Math.sign(n)), String(ms)).not.toBe(shown(ms))
      }
    },
  )
})
