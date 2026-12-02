import { afterEach, describe, expect, it } from "vitest"
import { setFormatLocale } from "../../format/index.js"
import type { ChartUnit } from "../../format/chart-types.js"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import { valueTextAt } from "./chart-values.js"
import { bandOf, bandText, heatBands, heatDigits, type HeatBand } from "./heat-bands.js"

/**
 * A heat grid's words held to its bands over every unit it takes and a sweep of spans, from 1 to
 * ten million and from a millisecond to nine days, from zero and across it: each band's bounds
 * read apart from their neighbours' and in the order of their values, in the legend and as the
 * table and the tooltip write a cell (`valueTextAt` in the grid's digits), and two cells of
 * different bands never show the same figure. The one exception is a value finer than its unit's
 * last digit, which rounds onto the bound above it ("Rounding at a bound"): it lies within half
 * that digit under the next band's lowest value and reads as that value, never anything wider
 * over these spans, whose maxima start at 1. An average whose highest value lies under 1 and off
 * its last digit is wider (the lone round step is split at that value, so one up to a whole digit
 * under it reads as it), a grid this sweep does not build.
 * A duration rounds nowhere: the kit writes it whole toward zero and it draws where its figure
 * says, so it has no exception at all.
 */

afterEach(() => {
  setFormatLocale(undefined)
})

const en = UI_MESSAGES.en
const NBSP = " "

/** A unit the grid takes, and the last digit its cells round to (none where they never round). */
interface UnitCase {
  name: string
  unit: ChartUnit
  /** Whole values only: a grid of counts that are no averages. */
  whole?: boolean
  last: (bands: readonly HeatBand[]) => number | null
}

const PERCENT: UnitCase = {
  name: "percentages",
  unit: "percent",
  last: (bands) => 10 ** -heatDigits(bands),
}

const UNITS: UnitCase[] = [
  { name: "counts", unit: "count", whole: true, last: () => null },
  // An average: `Intl` writes a count in three fraction digits at most.
  { name: "averages of counts", unit: "count", last: () => 0.001 },
  PERCENT,
  { name: "whole numbers", unit: { number: { maximumFractionDigits: 0 } }, last: () => 1 },
  {
    name: "kilobytes to a tenth",
    unit: { number: { style: "unit", unit: "kilobyte", maximumFractionDigits: 1 } },
    last: () => 0.1,
  },
  { name: "euros", unit: { number: { style: "currency", currency: "EUR" } }, last: () => 0.01 },
]

const DURATION: UnitCase = { name: "durations", unit: "duration", last: () => null }

/** `perDecade` values a decade on a log scale from `from` to `to`, both included. */
function logSweep(from: number, to: number, perDecade: number): number[] {
  const steps = Math.round(Math.log10(to / from) * perDecade)
  return Array.from({ length: steps + 1 }, (_, i) => from * 10 ** (i / perDecade))
}

/** Each highest value from zero, a third of it below zero, and as far below as above. */
const spansOf = (maxima: readonly number[]) =>
  maxima.flatMap((max) => [0, -max / 3, -max].map((min) => ({ min, max })))

const SPANS = spansOf(logSweep(1, 1e7, 6))
const DURATION_SPANS = spansOf([...logSweep(1, 9 * 86_400_000, 8), 1500, 1700, 2000, 2500])

/** `n` values spread over the span, always the same ones (the golden ratio's fractions). */
const spread = (min: number, max: number, n: number) =>
  Array.from({ length: n }, (_, i) => min + ((i * 0.618033988749895) % 1) * (max - min))

/** A fraction among an average's values, so its bands stay where its probes find them. */
const markOf = (max: number) => Math.floor(max) / 2 + 0.25

/** The values that cut a grid of `min` to `max` in its bands, before its probes are known. */
const endsOf = (c: UnitCase, min: number, max: number) =>
  c.whole ? [Math.round(min), Math.round(max)] : [min, max, markOf(max)]

/**
 * The values a grid over `min` to `max` probes: a spread between its ends, and around each band's
 * lowest value `b` the values a reader could mistake for it, a whole last digit and a quarter of
 * one under it and a quarter over (a whole count, or a millisecond and less around a duration's).
 */
function probes(c: UnitCase, min: number, max: number, bands: readonly HeatBand[]): number[] {
  const last = c.last(bands) ?? 1
  const near = bands.flatMap(({ from: b, to }) => [b, to, b - last, b - last / 4, b + last / 4])
  const values = [...spread(min, max, 24), ...near].filter((n) => n >= min && n <= max)
  return c.whole ? values.map((n) => Math.round(n)) : values
}

/** A grid's bands, its figures and the values it probes, for one unit over one span. */
function gridOf(c: UnitCase, min: number, max: number) {
  const ends = endsOf(c, min, max)
  const before = heatBands(ends, c.unit)
  const values = [...ends, ...probes(c, min, max, before)]
  const bands = heatBands(values, c.unit)
  const at = { locale: "en", digits: heatDigits(bands) }
  const figures = new Map<number, string>()
  const figure = (n: number) => {
    const text = figures.get(n) ?? valueTextAt(n, c.unit, en, at).shown
    figures.set(n, text)
    return text
  }
  const legend = bands.map((band) => bandText(band, c.unit, en, at))
  return { before, values, bands, figure, legend, last: c.last(bands) }
}

type Grid = ReturnType<typeof gridOf>

/** Where the legend writes a band from one bound to another, the two read apart. */
function legendFindings({ legend }: Grid): string[] {
  const findings = legend.flatMap((text) => {
    const [from, to] = text.split("–")
    return to !== undefined && from === to.replace(`<${NBSP}`, "") ? [`${text} reads alike`] : []
  })
  if (new Set(legend).size !== legend.length) findings.push(`${legend.join(" | ")} repeats`)
  return findings
}

/** Each band's lowest value reads apart from the next band's, as a cell of it would read. */
function boundFindings({ bands, figure }: Grid): string[] {
  return bands.slice(1).flatMap((band, i) => {
    const below = bands[i]
    if (!below || below.from >= band.from) return [`${String(band.from)} out of order`]
    return figure(below.from) === figure(band.from) ? [`${figure(band.from)} bounds two bands`] : []
  })
}

/**
 * The figures in the order of their values: a figure, once another follows it, never comes back,
 * so bounds that read apart read in the order of their values too.
 */
function orderFindings({ values, bands, figure }: Grid): string[] {
  const sorted = [...values, ...bands.flatMap((band) => [band.from, band.to])].sort((a, b) => a - b)
  const seen = new Set<string>()
  let previous: string | null = null
  const findings: string[] = []
  for (const n of sorted) {
    const text = figure(n)
    if (text !== previous && seen.has(text)) findings.push(`${text} comes back at ${String(n)}`)
    seen.add(text)
    previous = text
  }
  return findings
}

/**
 * Two cells of different bands that show the same figure: allowed only where the lower lies in
 * the band right under the other's, within half the unit's last digit under that band's lowest
 * value, and reads as that value (it rounds onto the bound).
 */
function cellFindings({ values, bands, figure, last }: Grid, unit: ChartUnit): string[] {
  const byFigure = new Map<string, number[]>()
  for (const n of values) byFigure.set(figure(n), [...(byFigure.get(figure(n)) ?? []), n])
  const indexOf = (n: number) => {
    const band = bandOf(bands, n, unit)
    return band ? bands.indexOf(band) : -1
  }
  return [...byFigure].flatMap(([text, ns]) => {
    const top = Math.max(...ns.map(indexOf))
    const bound = bands[top]?.from ?? 0
    const roundsOnto = (n: number) =>
      last !== null &&
      indexOf(n) === top - 1 &&
      bound - n <= last / 2 + Math.abs(bound) * 1e-12 &&
      figure(bound) === text
    return ns
      .filter((n) => indexOf(n) !== top && !roundsOnto(n))
      .map((n) => `${String(n)} reads ${text} in two bands`)
  })
}

function findings(c: UnitCase, min: number, max: number): string[] {
  const grid = gridOf(c, min, max)
  const probed = JSON.stringify(grid.bands) === JSON.stringify(grid.before)
  return [
    ...(probed ? [] : ["the probes moved the bands"]),
    ...legendFindings(grid),
    ...boundFindings(grid),
    ...orderFindings(grid),
    ...cellFindings(grid, c.unit),
  ].map((finding) => `${c.name} ${String(min)}..${String(max)}: ${finding}`)
}

describe("a heat grid's figures against its bands", () => {
  it.each(UNITS.map((c) => [c.name, c] as const))(
    "never read alike across two bands in %s, but where a value rounds onto a bound",
    (_, c) => {
      expect(SPANS.flatMap(({ min, max }) => findings(c, min, max))).toEqual([])
    },
  )

  it("never read alike across two bands in durations, which round nowhere", () => {
    expect(DURATION_SPANS.flatMap(({ min, max }) => findings(DURATION, min, max))).toEqual([])
  })

  it("allows exactly the value that rounds onto a bound, never one a whole digit under it", () => {
    const grid = gridOf(PERCENT, 0, 0.25)
    expect(grid.legend[1]).toBe(`0.05%–<${NBSP}0.1%`)
    // 0.0999 % lies in `0.05%–< 0.1%` and reads 0.1%, as 0.1 % of the next band does: allowed.
    expect([grid.figure(0.0999), grid.figure(0.1)]).toEqual(["0.1%", "0.1%"])
    expect(cellFindings({ ...grid, values: [0.0999, 0.1] }, "percent")).toEqual([])
    // 0.09 % reads apart. Were it written 0.1%, a whole digit under the bound, that would be a
    // finding: over these spans the exception is half a digit wide, no wider.
    expect(grid.figure(0.09)).toBe("0.09%")
    const coarse = { ...grid, figure: (n: number) => (n >= 0.09 && n < 0.15 ? "0.1%" : "") }
    expect(cellFindings({ ...coarse, values: [0.09, 0.1] }, "percent")).toEqual([
      "0.09 reads 0.1% in two bands",
    ])
  })

  it("gives a duration no exception: one that rounds onto a bound draws in the bound's band", () => {
    const grid = gridOf(DURATION, 0, 2500)
    expect(grid.legend).toEqual([`0–<${NBSP}1s`, "1s–2s"])
    expect(grid.last).toBeNull()
    // 999.6 ms reads 1s and draws with 1,000 ms; 1,200 and 1,700 ms read 1s in one band.
    const values = [999.6, 1000, 1200, 1700, 1999.6, 2000]
    expect(values.map(grid.figure)).toEqual(["1s", "1s", "1s", "1s", "2s", "2s"])
    expect(cellFindings({ ...grid, values }, "duration")).toEqual([])
  })
})
