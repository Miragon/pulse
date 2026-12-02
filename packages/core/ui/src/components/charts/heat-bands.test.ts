import { afterEach, describe, expect, it } from "vitest"
import { setFormatLocale, type Count } from "../../format/index.js"
import type { ChartUnit } from "../../format/chart-types.js"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import { valueTextAt } from "./chart-values.js"
import { bandOf, bandText, heatBands, heatDigits, heatRampOf, type HeatBand } from "./heat-bands.js"

/**
 * A heat grid's bands (K7 of #768): at most five, in round steps from zero to the highest value,
 * each on a step of its ramp, the highest values on the strongest; an unknown value in none, a
 * lower bound in its bound's band with the top band then naming no end.
 */

afterEach(() => {
  setFormatLocale(undefined)
})

const NBSP = " "
const en = UI_MESSAGES.en

/** Each band as its legend writes it, with its step. */
function legend(values: readonly Count[], unit: ChartUnit = "count", locale = "en") {
  const bands = heatBands(values, unit)
  const at = { locale, digits: heatDigits(bands) }
  return bands.map((band) => [bandText(band, unit, en, at), band.step])
}

describe("heatBands", () => {
  it("gives each count its band where five or fewer lie between zero and the highest", () => {
    expect(legend([0, 1, 2])).toEqual([
      ["0", 5],
      ["1", 3],
      ["2", 1],
    ])
    expect(legend([4, 0, 2])).toEqual([
      ["0", 5],
      ["1", 4],
      ["2", 3],
      ["3", 2],
      ["4", 1],
    ])
    expect(legend([1])).toEqual([
      ["0", 5],
      ["1", 1],
    ])
  })

  it("steps counts in round steps, each band to the last count before the next", () => {
    expect(legend([3, 12, 7])).toEqual([
      ["0–4", 5],
      ["5–9", 3],
      ["10–12", 1],
    ])
    expect(legend([10, 0])).toEqual([
      ["0–1", 5],
      ["2–3", 4],
      ["4–5", 3],
      ["6–7", 2],
      ["8–10", 1],
    ])
    expect(legend([1234, 87], "count", "de")).toEqual([
      ["0–499", 5],
      ["500–999", 3],
      ["1.000–1.234", 1],
    ])
  })

  it("puts a grid of zeros in one band on the lightest step, and gives none where nothing is known", () => {
    expect(legend([0, 0, null])).toEqual([["0", 5]])
    expect(heatBands([null, null], "count")).toEqual([])
    expect(heatBands([], "count")).toEqual([])
    // What a source's data holds where the types do not: a string or NaN is unknown, never 0.
    expect(heatBands(["12", Number.NaN] as unknown as Count[], "count")).toEqual([])
  })

  it("steps other units in their round steps, the top band ending at the highest value", () => {
    // A bound where the next band starts is that band's: `< 10%` says so, never `0%–10%` and
    // `10%–20%` both naming 10 %.
    expect(legend([3.7, 37.5, 12], "percent")).toEqual([
      [`0%–<${NBSP}10%`, 5],
      [`10%–<${NBSP}20%`, 4],
      [`20%–<${NBSP}30%`, 2],
      ["30%–37.5%", 1],
    ])
    expect(legend([95 * 60_000, 20 * 60_000], "duration")).toEqual([
      [`0–<${NBSP}30m 0s`, 5],
      [`30m 0s–<${NBSP}1h 0m`, 4],
      [`1h 0m–<${NBSP}1h 30m`, 2],
      ["1h 30m–1h 35m", 1],
    ])
    const eur = { number: { style: "currency", currency: "EUR" } } as const
    expect(legend([1250.5, 300], eur)).toEqual([
      [`€0.00–<${NBSP}€500.00`, 5],
      [`€500.00–<${NBSP}€1,000.00`, 3],
      ["€1,000.00–€1,250.50", 1],
    ])
  })

  it("spans a value below zero from its round step, the lowest band the lightest", () => {
    expect(legend([-3, 1])).toEqual([
      ["-3", 5],
      ["-2", 4],
      ["-1", 3],
      ["0", 2],
      ["1", 1],
    ])
    expect(legend([-25, 40])).toEqual([
      ["-40–-21", 5],
      ["-20–-1", 4],
      ["0–19", 2],
      ["20–40", 1],
    ])
    // Five steps of 2 % would take six bands either side of zero: the next round step takes three.
    expect(legend([-3, 7], "percent")).toEqual([
      [`-5%–<${NBSP}0%`, 5],
      [`0%–<${NBSP}5%`, 3],
      ["5%–7%", 1],
    ])
  })

  it("names no end for the top band of a grid with a lower bound, which lies in its bound's band", () => {
    const values: Count[] = [3, { atLeast: 12 }, { atLeast: 2 }, 7]
    expect(legend(values)).toEqual([
      ["0–4", 5],
      ["5–9", 3],
      [`≥${NBSP}10`, 1],
    ])
    const bands = heatBands(values, "count")
    expect(bandOf(bands, { atLeast: 12 }, "count")?.step).toBe(1)
    expect(bandOf(bands, { atLeast: 2 }, "count")?.step).toBe(5)
    expect(bands.map((band) => band.open)).toEqual([false, false, true])
  })

  it.each([1, 4, 5, 6, 9, 11, 13, 24, 25, 99, 101, 999, 4321, 12_345])(
    "covers 0 to %i in at most five bands that join, the highest value in the top one",
    (max) => {
      for (const unit of ["count", "percent"] as const) {
        const bands = heatBands([0, max], unit)
        expect(bands.length, unit).toBeLessThanOrEqual(5)
        expect(bands[0]?.from, unit).toBe(0)
        expect(bands.at(-1)?.to, unit).toBe(max)
        expect(bandOf(bands, max, unit), unit).toBe(bands.at(-1))
        expect(bands.at(-1)?.step, unit).toBe(1)
        const joins = (band: HeatBand, i: number) =>
          i === 0 || band.from === (bands[i - 1]?.to ?? 0) + (unit === "count" ? 1 : 0)
        expect(bands.every(joins), unit).toBe(true)
      }
    },
  )
})

describe("bandText", () => {
  it("writes percentages in the digits their step needs, so no two bands read alike", () => {
    const values = [0, 0.04, 0.12, 0.19, 0.25]
    expect(legend(values, "percent")).toEqual([
      [`0%–<${NBSP}0.05%`, 5],
      [`0.05%–<${NBSP}0.1%`, 4],
      [`0.1%–<${NBSP}0.15%`, 3],
      [`0.15%–<${NBSP}0.2%`, 2],
      ["0.2%–0.25%", 1],
    ])
    // The tooltip and the table write each cell in the same digits: 0.12 % and 0.08 % lie in
    // different bands and read apart, never both 0.1 %.
    const at = { locale: "en", digits: heatDigits(heatBands(values, "percent")) }
    expect(at.digits).toBe(2)
    const shown = (n: number) => valueTextAt(n, "percent", en, at).shown
    expect([0.25, 0.12, 0.08].map(shown)).toEqual(["0.25%", "0.12%", "0.08%"])
    expect(heatDigits(heatBands([0, 37.5], "percent"))).toBe(1)
  })

  it("says what holds where the top band's highest value reads as its lowest", () => {
    // 0.2 % and 0.2001 % both read 0.2% in the bands' two digits: the band holds at least 0.2 %.
    expect(legend([0, 0.2001], "percent").at(-1)).toEqual([`≥${NBSP}0.2%`, 1])
  })

  it("bounds durations only where the kit writes them, a second apart past a second", () => {
    // Steps of 500 ms would bound a band at 1,500 ms, which the kit writes 1s as it writes the
    // band's start: 0 to 2 s, and 0 to 2.5 s (2,500 ms reads 2s), step by a second instead.
    const toTwo = [
      [`0–<${NBSP}1s`, 5],
      ["1s–2s", 1],
    ]
    expect(legend([0, 700, 1200, 1700, 2000], "duration")).toEqual(toTwo)
    expect(legend([0, 700, 1200, 1700, 2500], "duration")).toEqual(toTwo)
    // 1,700 ms reads 1s, so the highest figure is 1s: five bands of 200 ms up to it.
    expect(legend([0, 700, 1200, 1700], "duration").map(([text]) => text)).toEqual([
      `0–<${NBSP}200ms`,
      `200ms–<${NBSP}400ms`,
      `400ms–<${NBSP}600ms`,
      `600ms–<${NBSP}800ms`,
      "800ms–1s",
    ])
    expect(legend([0, 1500, 4200], "duration").map(([text]) => text)).toEqual([
      `0–<${NBSP}1s`,
      `1s–<${NBSP}2s`,
      `2s–<${NBSP}3s`,
      "3s–4s",
    ])
    // Below zero the kit writes toward zero too (-2,500 ms reads -2s).
    expect(legend([-3000, -2500, -1500, 0], "duration").map(([text]) => text)).toEqual([
      `-3s–<${NBSP}-2s`,
      `-2s–<${NBSP}-1s`,
      "-1s–0",
    ])
  })

  it("draws a duration in the band of its figure, so cells of two bands never read alike", () => {
    const cells = (values: number[]) => {
      const bands = heatBands(values, "duration")
      const at = { locale: "en", digits: heatDigits(bands) }
      return values.map((n) => [
        valueTextAt(n, "duration", en, at).shown,
        bandOf(bands, n, "duration")?.step,
      ])
    }
    // 1,200 ms and 1,700 ms both read 1s: one band, never two.
    expect(cells([0, 700, 1200, 1700])).toEqual([
      ["0ms", 5],
      ["700ms", 2],
      ["1s", 1],
      ["1s", 1],
    ])
    expect(cells([0, 700, 1200, 1700, 2000])).toEqual([
      ["0ms", 5],
      ["700ms", 5],
      ["1s", 1],
      ["1s", 1],
      ["2s", 1],
    ])
    expect(
      cells([0, 1999.6, 2500]).map(([text, step]) => `${String(text)}@${String(step)}`),
    ).toEqual(["0ms@5", "2s@1", "2s@1"])
    // -1,500 ms reads -1s and draws with -1,000 ms, never in the band `-2s–< -1s`.
    expect(cells([-3000, -2500, -1500, -1000, 0])).toEqual([
      ["-3s", 5],
      ["-2s", 3],
      ["-1s", 1],
      ["-1s", 1],
      ["0ms", 1],
    ])
  })

  it("gives each value its band where a unit's finest step leaves five or fewer", () => {
    const eur = { number: { style: "currency", currency: "EUR" } } as const
    expect(legend([0, 0.01], eur)).toEqual([
      ["€0.00", 5],
      ["€0.01", 1],
    ])
    expect(legend([0.03, 0], eur).map(([text]) => text)).toEqual([
      "€0.00",
      "€0.01",
      "€0.02",
      "€0.03",
    ])
    expect(legend([0, 1], "duration")).toEqual([
      ["0ms", 5],
      ["1ms", 1],
    ])
  })

  it("never puts the highest value in the band and step of a zero", () => {
    // One round step from 0 to 1 holds both: it splits at the highest value.
    expect(legend([0, 0.4])).toEqual([
      [`0–<${NBSP}0.4`, 5],
      ["0.4", 1],
    ])
    const bands = heatBands([0, 0.4], "count")
    expect([bandOf(bands, 0, "count")?.step, bandOf(bands, 0.4, "count")?.step]).toEqual([5, 1])
  })

  it("ends a band of counts with a fraction (an average) where the next starts", () => {
    expect(legend([0, 0.4, 2.6, 7.3])).toEqual([
      [`0–<${NBSP}2`, 5],
      [`2–<${NBSP}4`, 4],
      [`4–<${NBSP}6`, 2],
      ["6–7.3", 1],
    ])
  })
})

describe("bandOf", () => {
  const bands = heatBands([0, 37.5], "percent")

  it("finds the band whose lowest value a value reaches, a bound into the higher band", () => {
    expect(bandOf(bands, 9.99, "percent")?.from).toBe(0)
    expect(bandOf(bands, 10, "percent")?.from).toBe(10)
    expect(bandOf(bands, 37.5, "percent")?.from).toBe(30)
    // The band a bound starts holds it, as its words say (`10%–< 20%`).
    expect(bands.map((band) => band.endsBefore)).toEqual([true, true, true, false])
  })

  it("finds none for an unknown value, which is hatched, never the lightest band", () => {
    expect(bandOf(bands, null, "percent")).toBeNull()
    expect(bandOf(bands, "12" as unknown as Count, "percent")).toBeNull()
    expect(bandOf([], 4, "count")).toBeNull()
  })
})

describe("heatRampOf", () => {
  it("takes the blue ramp, and the red bands for a grid of incident counts", () => {
    expect(heatRampOf("Started", undefined, "count")).toBe("blue")
    expect(heatRampOf("Started", null, "duration")).toBe("blue")
    expect(heatRampOf("Incidents", "incident", "count")).toBe("red")
  })

  it("refuses another kind and incidents in another unit, in words that name the grid", () => {
    expect(() => heatRampOf("Late", "danger", "count")).toThrow(
      new RangeError(
        'A HeatGrid draws "Late" of kind "danger" on the blue ramp: red is for open incidents (kind "incident") and the page\'s alarm (kind "alarm") only, and no other kind exists.',
      ),
    )
    expect(() => heatRampOf("Incidents", "incident", "duration")).toThrow(
      new RangeError(
        'A HeatGrid of kind "incident" counts open incidents: its unit is "count", never "duration".',
      ),
    )
  })
})
