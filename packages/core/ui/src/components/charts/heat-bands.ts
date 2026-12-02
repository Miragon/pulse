import { chartValueOf, type Count } from "../../format/index.js"
import { NBSP } from "../../format/locale.js"
import type { ChartSeries, ChartUnit } from "../../format/chart-types.js"
import { rampSeriesFindings } from "../../format/ramp-series.js"
import type { Span } from "./chart-layout.js"
import { numberDigits, numberFormatOf } from "./chart-number.js"
import {
  boundOf,
  durationShown,
  niceTicks,
  spanOf,
  stepDigits,
  tickText,
  valueTextAt,
  type ValueAt,
  type ValueWords,
} from "./chart-values.js"

/**
 * The bands a `HeatGrid`'s cells take (owner decision K7 of #768, 2026-11-30): at most five, in
 * round steps over the grid's values from zero, each a step of one ramp, the blue data-viz ramp
 * (`--chart-1` to `--chart-5`) or, for a grid of open incidents or of the page's alarm, the red
 * bands derived from `--danger` (`--chart-danger-1` to `--chart-danger-5`). Pure, so the bounds and
 * their words are tested without a render; the cells that draw them are `heat-cells.tsx`'s.
 */

/** A ramp's step: 1 stands off the surface most (a grid's highest values), 5 is nearest to it. */
export type RampStep = 1 | 2 | 3 | 4 | 5

/** The ramp a grid's cells take: the blue data-viz ramp, or the red bands (incidents, an alarm). */
export type HeatRamp = "blue" | "red"

/** One band of a grid: the values from `from` to `to`, drawn in its ramp's `step`. */
export interface HeatBand {
  /** Its lowest value. */
  from: number
  /**
   * Its highest: in counts the last whole count it holds, in other units where the next band
   * starts (`endsBefore`); the top band's is the grid's highest value (a duration's as its figure
   * says it, {@link figureOf}).
   */
  to: number
  /**
   * `to` is where the next band starts, so the band holds the values below it (`20%–< 40%`), and
   * a value on it lies in the next band.
   */
  endsBefore: boolean
  /**
   * The top band of a grid that holds a lower bound: a value only known to be at least its bound
   * may lie past every other one, so the band names no end (`≥ 10`).
   */
  open: boolean
  step: RampStep
}

/** The most bands a grid takes: the ramp's five steps. */
const BANDS_MAX = 5

const isLowerBound = (value: Count): boolean => typeof value === "object" && value !== null

/**
 * The ramp of a grid of `kind` in `unit`: blue, or red for `kind: "incident"`, whose cells count
 * open incidents, and for `kind: "alarm"`, whose cells count what the page alarms on (late
 * shipments a day). Red is for those two only, so a grid of another kind throws in the words of
 * the ramp check of `./format` (`rampSeriesFindings`, the rule's one home), and so does a red grid
 * in a unit other than counts, each naming the `chart` (a `HeatCalendar` too): its bands say how
 * many, from none, and a measure (a delay, a share) is no alarm by itself.
 */
export function heatRampOf(
  label: string,
  kind: unknown,
  unit: ChartUnit,
  chart = "HeatGrid",
): HeatRamp {
  const series = { key: label, label, kind } as ChartSeries
  const [finding] = rampSeriesFindings([series], `A ${chart}`)
  if (finding) throw new RangeError(finding.message)
  if (kind === undefined || kind === null) return "blue"
  if (unit !== "count") {
    const counted =
      kind === "alarm"
        ? `"alarm" counts what the page alarms on`
        : `"incident" counts open incidents`
    throw new RangeError(
      `A ${chart} of kind ${counted}: its unit is "count", never ${JSON.stringify(unit)}.`,
    )
  }
  return "red"
}

/**
 * The number a value's figure says, which places it in its band: a duration as the kit writes it,
 * whole in its two largest units toward zero (1,700 ms reads `1s` and draws where 1,000 ms does,
 * -1,700 ms reads `-1s`), so a cell's colour and its figure never name two bands; a value of any
 * other unit as it is, its last digit rounded only where it is written.
 */
function figureOf(value: Count, unit: ChartUnit): Count {
  const read = chartValueOf(value)
  if (unit !== "duration") return read
  if (typeof read === "number") return durationShown(read)
  return read ? { atLeast: durationShown(read.atLeast) } : read
}

/**
 * A bound a figure can say: a duration the kit writes as it is (`1s`, `1m 30s`, never 1,500 ms,
 * which it writes `1s`, as it writes the band's start), any value of another unit, whose round
 * steps are never finer than it is written.
 */
const isWritten = (n: number, unit: ChartUnit): boolean =>
  unit !== "duration" || durationShown(n) === n

/**
 * The ticks of at most five round steps over `span`, as an axis of `unit` takes them (whole for
 * counts, whole units for durations), zero among them, each a bound its figure says: the most
 * intervals asked for that keep to five, since an axis with values on both sides of zero takes
 * one more, and whose every tick a duration's figure can say (0 to 2 s steps by a second, since
 * the kit writes 1,500 ms `1s`). One interval always does: its step is a duration the kit writes.
 */
function bandTicks(span: Span, unit: ChartUnit): number[] {
  for (let intervals = BANDS_MAX; intervals > 1; intervals -= 1) {
    const ticks = niceTicks(span, unit, intervals)
    if (ticks.length - 1 <= BANDS_MAX && ticks.every((n) => isWritten(n, unit))) return ticks
  }
  return niceTicks(span, unit, 1)
}

/** A band's bounds before its step is known. */
type Bounds = Pick<HeatBand, "from" | "to" | "endsBefore">

/** A number without the float noise of a sum (`0.030000000000000002`). */
const clean = (n: number): number => Number(n.toPrecision(12))

/**
 * The finest step a unit's values are written in, where it has one: a whole count, a millisecond,
 * the last digit of a page's own number (a cent of euros); none for a percentage.
 */
function resolutionOf(unit: ChartUnit): number | null {
  if (unit === "count" || unit === "duration") return 1
  if (unit === "percent") return null
  return 10 ** -numberDigits(numberFormatOf(unit))
}

/**
 * One band per value the unit writes, where five or fewer lie in `span` (0, 1, 2 counts; €0.00
 * and €0.01): its ends written in the unit's finest step, else `null`.
 */
function valueBounds({ min, max }: Span, unit: ChartUnit): Bounds[] | null {
  const step = resolutionOf(unit)
  const onStep = (n: number) => step !== null && Math.abs(n / step - Math.round(n / step)) < 1e-9
  if (step === null || !onStep(min) || !onStep(max)) return null
  const count = Math.round((max - min) / step) + 1
  if (count > BANDS_MAX) return null
  return Array.from({ length: count }, (_, i) => {
    const value = clean(min + i * step)
    return { from: value, to: value, endsBefore: false }
  })
}

/**
 * The bands of round steps over `span`, the top one to the highest value: in whole counts each to
 * the last count before the next (0–4, 5–9), in other units, and counts with a fraction (an
 * average), each to where the next starts.
 */
function tickBounds(span: Span, unit: ChartUnit, whole: boolean): Bounds[] {
  const ticks = bandTicks(span, unit)
  const last = ticks.length - 2
  return ticks.slice(0, -1).map((from, i) => {
    const next = ticks[i + 1] ?? from
    if (i === last) return { from, to: span.max, endsBefore: false }
    return unit === "count" && whole
      ? { from, to: next - 1, endsBefore: false }
      : { from, to: next, endsBefore: true }
  })
}

/**
 * The bands over `span`: one per value the unit writes where five or fewer lie in it, else round
 * steps. One round step that holds both the lowest and the highest value is split at the highest,
 * so a grid's highest value never shares its band, and its step, with a zero.
 */
function boundsOf(span: Span, unit: ChartUnit, whole: boolean): Bounds[] {
  const bounds = valueBounds(span, unit) ?? tickBounds(span, unit, whole)
  const [only] = bounds
  if (bounds.length > 1 || !only || only.from === only.to) return bounds
  return [
    { from: only.from, to: only.to, endsBefore: true },
    { from: only.to, to: only.to, endsBefore: false },
  ]
}

/**
 * The step of the band at `index` among `count`, the lowest values on the lightest step (5) and
 * the highest on the step that stands off the surface most (1), the steps between spread evenly
 * so neighbours stay as far apart as the bands allow (three bands take 5, 3 and 1). A grid of one
 * band holds zeros alone (the span always holds zero, and a band of more is split), so it takes
 * the lightest step.
 */
function stepOf(index: number, count: number): RampStep {
  if (count === 1) return 5
  return (BANDS_MAX - Math.round((index * (BANDS_MAX - 1)) / (count - 1))) as RampStep
}

/**
 * The bands of a grid whose cells hold `values`, from its lowest band to its highest: the figures
 * each draws (a lower bound by its bound, an unknown one not at all, a duration as it is written)
 * from zero, or from the lowest below it, to the highest, in at most five round steps. No band
 * where no value is known: every cell is unknown, so every cell is hatched.
 */
export function heatBands(values: readonly Count[], unit: ChartUnit): HeatBand[] {
  const read = values.map((value) => figureOf(value, unit))
  if (read.every((value) => value === null)) return []
  const whole = read.every((value) => Number.isInteger(boundOf(value) ?? 0))
  const bounds = boundsOf(spanOf(read), unit, whole)
  const open = read.some(isLowerBound)
  return bounds.map((band, i) => ({
    ...band,
    open: open && i === bounds.length - 1,
    step: stepOf(i, bounds.length),
  }))
}

/**
 * The fraction digits a grid's percentages take: those its bands' round step needs, one at least
 * as on every chart, so each band's bounds read apart (`0.05%`, `0.1%`) and so does each cell's
 * figure in the tooltip and the table from a figure of another band.
 */
export function heatDigits(bands: readonly HeatBand[]): number {
  const stepped = bands.find((band) => band.endsBefore)
  return Math.max(1, stepped ? stepDigits(clean(stepped.to - stepped.from)) : 0)
}

/**
 * The band a value of `unit` draws in: the last whose lowest value its figure reaches (a lower
 * bound by its bound, so it lies in its band or a higher one, a duration as it is written),
 * `null` for an unknown value, which is hatched.
 */
export function bandOf(bands: readonly HeatBand[], value: Count, unit: ChartUnit): HeatBand | null {
  const n = boundOf(figureOf(value, unit))
  if (n === null) return null
  return bands.reduce<HeatBand | null>((found, band) => (band.from <= n ? band : found), null)
}

/**
 * A band's bound in the grid's unit through the kit's formatters, as the tooltip and the table
 * write a value (a percentage in the grid's digits), a duration's zero as an axis writes it (`0`).
 */
function boundText(n: number, unit: ChartUnit, words: ValueWords, at: ValueAt): string {
  if (unit === "duration") return tickText(n, unit, [], at.locale)
  return valueTextAt(n, unit, words, at).shown
}

/**
 * A band's bounds as its legend writes them, in the grid's unit through the kit's formatters (a
 * percentage in the grid's digits, {@link heatDigits}), each bound a figure the unit writes apart
 * from its neighbours' (a duration's whole in its units, {@link bandTicks}): one figure for a band
 * of one value (`3`), the last whole count of a band of counts (`10–19`), `< 40%` where the next
 * band starts (`20%–< 40%`, so 40 % reads as the next band's), and `≥ 10` for the top band of a
 * grid with a lower bound in it, or of one whose highest value reads as its lowest (`≥ 0.2%` for
 * 0.2 to 0.2001 %), which only says what holds. Values finer than a number's last digit can
 * still read alike (euros of 0 and 0.004 both read `€0.00`).
 */
export function bandText(band: HeatBand, unit: ChartUnit, words: ValueWords, at: ValueAt): string {
  const from = boundText(band.from, unit, words, at)
  if (band.open) return `≥${NBSP}${from}`
  if (band.from === band.to) return valueTextAt(band.from, unit, words, at).shown
  const to = boundText(band.to, unit, words, at)
  if (band.endsBefore) return `${from}–<${NBSP}${to}`
  return to === from ? `≥${NBSP}${from}` : `${from}–${to}`
}
