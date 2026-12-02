import {
  chartValueOf,
  formatDuration,
  formatNumber,
  formatPercent,
  type Count,
} from "../../format/index.js"
import { durationWritten } from "../../format/duration.js"
import { EMPTY, NBSP } from "../../format/locale.js"
import { compactCountText, countText, countWords } from "../../lib/count-words.js"
import type { UiMessages } from "../../locale/message-types.js"
import type { ChartUnit } from "../../format/chart-types.js"
import type { Span } from "./chart-layout.js"
import { numberDigits, numberFormatOf, numberText, numberTickText } from "./chart-number.js"

/**
 * A chart's numbers in words and on its axis, each through the kit's formatters: counts in the
 * kit's locale like the words around them (`TabCount`'s), durations, percentages and a number of
 * the page's own in the formatters' locale. Pure, so the scale and the words are tested without
 * a render.
 */

/** The number a value draws: an exact one, a lower bound's bound, or `null` for none. */
export function boundOf(value: Count): number | null {
  const n = typeof value === "object" && value !== null ? value.atLeast : value
  return typeof n === "number" && Number.isFinite(n) ? n : null
}

const isLowerBound = (value: Count): boolean => typeof value === "object" && value !== null

/** The words a value needs where the screen shows a sign: a lower bound and no value. */
export interface ValueWords {
  count: UiMessages["count"]
  common: Pick<UiMessages["common"], "noValue">
}

/** A value on screen (`1,234`, `≥ 2,000`, `3m 7s`, `—`) and as a screen reader hears it. */
export interface ValueText {
  shown: string
  spoken: string
}

/** The most fraction digits a percentage takes to say a part is neither none nor all. */
const PERCENT_DIGITS_MAX = 6

/** The ends a percentage never reaches by rounding: none, all, and all of it lost. */
const PERCENT_ENDS = [0, 100, -100]

/**
 * A percentage (percent units: 3.7 means 3.7 %) in at most `digits` fraction digits, more where
 * fewer would round it to 0 %, 100 % or -100 % without being it: a share that is not zero never
 * reads as none (`0.03%`), nor one short of the whole as all (`99.97%`), nor a change short of
 * all lost as all of it (`-99.97%`).
 */
export function percentText(percent: number, digits: number): string {
  let fraction = Math.max(0, digits)
  const roundsTo = (end: number) =>
    percent !== end && Math.round(percent * 10 ** fraction) / 10 ** fraction === end
  while (fraction < PERCENT_DIGITS_MAX && PERCENT_ENDS.some(roundsTo)) fraction += 1
  return formatPercent(percent, { maximumFractionDigits: fraction })
}

/**
 * The fraction digits an axis stepping by `step` needs, so each tick reads apart: 0.05 takes 2; a
 * heat grid's bands take them too.
 */
export function stepDigits(step: number): number {
  return Number.isFinite(step) && step > 0 ? Math.max(0, -Math.floor(Math.log10(step))) : 0
}

/**
 * A duration as a chart writes it: one below zero (a difference) with the minus sign the
 * formatters' numbers take before it (`-1m 30s`, Swedish `−1m 30s`), never as the no value
 * `formatDuration` gives it; one that rounds to 0 ms as `0ms`, never `-0ms`.
 */
function durationText(ms: number): string {
  if (Math.round(ms) >= 0) return formatDuration(Math.max(0, ms))
  return `${formatNumber(-1).replace(formatNumber(1), "")}${formatDuration(-ms)}`
}

/**
 * The milliseconds a chart's duration text says for `ms`: whole in its two largest units toward
 * zero, as `formatDuration` writes it (1,700 ms reads `1s`, so 1,000; -1,700 ms reads `-1s`, so
 * -1,000), a heat grid's place for the value, so its band and its figure agree.
 */
export function durationShown(ms: number): number {
  if (Math.round(ms) >= 0) return durationWritten(Math.max(0, ms))
  return -durationWritten(-ms)
}

function unitText(n: number, unit: Exclude<ChartUnit, "count">, digits: number): string {
  if (unit === "duration") return durationText(n)
  if (unit === "percent") return percentText(n, digits)
  return numberText(n, numberFormatOf(unit))
}

/**
 * Where a value is written: the view's locale, and the fraction digits a percentage takes, one on
 * every chart but a heat grid, whose bands may step finer (`0.05%`), so no two cells in different
 * bands read alike.
 */
export interface ValueAt {
  locale: string
  digits: number
}

/**
 * A value as the tooltip, the table and the spoken words write it: a count as `TabCount` does
 * (`at least 2,000` spoken where `≥ 2,000` shows, `count unknown` where `—` shows), a duration, a
 * share or a number of the page's own through its formatter (a share in the digits that keep a
 * part from reading as 0 %, a number in its own), `no value` spoken where it has none, a lower
 * bound `at least` in every unit. A negative zero (`Math.round(-0.4)`, a parsed `-0`) reads 0, as
 * `chartValueOf` reads it, never `-0` or `≥ -0`.
 */
export function valueText(
  value: Count,
  unit: ChartUnit,
  words: ValueWords,
  locale: string,
): ValueText {
  return valueTextAt(value, unit, words, { locale, digits: 1 })
}

/** A value as {@link valueText} writes it, a percentage in at least `at.digits` fraction digits. */
export function valueTextAt(
  value: Count,
  unit: ChartUnit,
  words: ValueWords,
  { locale, digits }: ValueAt,
): ValueText {
  const read = chartValueOf(value)
  if (unit === "count") {
    return { shown: countText(read, locale), spoken: countWords(read, words.count, locale) }
  }
  const n = boundOf(read)
  if (n === null) return { shown: EMPTY, spoken: words.common.noValue }
  const text = unitText(n, unit, digits)
  if (!isLowerBound(read)) return { shown: text, spoken: text }
  return { shown: `≥${NBSP}${text}`, spoken: words.count.atLeast({ count: text }) }
}

/** Where an axis of counts turns compact (`10k`): from ten thousand, under it in full. */
const COMPACT_AXIS_FROM = 10_000

/**
 * A tick's label on the axis `ticks` (in even steps, zero among them): counts and a number of the
 * page's own in full under ten thousand and compact on an axis that reaches it either way (one
 * style per axis), shares and such a number in the fraction digits their step needs (`0.05%` on
 * an axis of 0.05 steps, `€50` on one of whole euros), so no two ticks read alike; a tick below
 * zero with the locale's minus sign.
 */
export function tickText(
  n: number,
  unit: ChartUnit,
  ticks: readonly number[],
  locale: string,
): string {
  // The zero line reads 0 on every axis, never "0ms" under an axis of minutes.
  if (unit === "duration") return n === 0 ? formatNumber(0) : durationText(n)
  const digits = stepDigits((ticks[1] ?? 1) - (ticks[0] ?? 0))
  if (unit === "percent") return formatPercent(n, { maximumFractionDigits: digits })
  const compact = reachOf(ticks) >= COMPACT_AXIS_FROM
  if (unit !== "count") return numberTickText(n, numberFormatOf(unit), compact ? null : digits)
  return compact ? compactCountText(n, locale) : countText(n, locale)
}

/** How far the axis `ticks` reaches from zero, either way. */
const reachOf = (ticks: readonly number[]): number =>
  Math.max(Math.abs(ticks[0] ?? 0), Math.abs(ticks[ticks.length - 1] ?? 0))

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** The steps a duration axis counts in, so its ticks read as whole units (`30s`, `5m`, `2h`). */
const DURATION_STEPS = [
  1,
  2,
  5,
  10,
  20,
  50,
  100,
  200,
  500,
  SECOND,
  2 * SECOND,
  5 * SECOND,
  10 * SECOND,
  15 * SECOND,
  30 * SECOND,
  MINUTE,
  2 * MINUTE,
  5 * MINUTE,
  10 * MINUTE,
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  2 * HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY,
  2 * DAY,
  7 * DAY,
]

/** The smallest 1, 2 or 5 times a power of ten at or above `raw`; a whole one for counts. */
function decimalStep(raw: number, whole: boolean): number {
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power
  return whole ? Math.max(1, step) : step
}

/**
 * The step an axis of `unit` counts in: a round one, whole for counts, in whole units for
 * durations, and never finer than a number of the page's own is written (an axis of whole euros
 * steps by a euro at least), so each tick reads apart.
 */
function stepFor(raw: number, unit: ChartUnit): number {
  if (unit === "duration") {
    return DURATION_STEPS.find((s) => s >= raw) ?? decimalStep(raw / DAY, true) * DAY
  }
  if (unit === "count" || unit === "percent") return decimalStep(raw, unit === "count")
  return Math.max(decimalStep(raw, false), 10 ** -numberDigits(numberFormatOf(unit)))
}

/** A number without the float noise of a multiplication (`0.30000000000000004`). */
const clean = (n: number): number => Number(n.toPrecision(12))

/**
 * The ticks of an axis over `span`: about `intervals` even steps of a round size, one more where
 * zero splits the span, from the first at or below its lowest value to the first at or above its
 * highest, so no mark reaches past an end tick, and zero always among them, where the zero line
 * draws. An axis with no value away from zero still has one step above it, so its zero line sits
 * at the foot.
 */
export function niceTicks(span: Span, unit: ChartUnit, intervals: number): number[] {
  const top = Number.isFinite(span.max) && span.max > 0 ? span.max : 0
  const bottom = Number.isFinite(span.min) && span.min < 0 ? span.min : 0
  const range = top - bottom
  const step = stepFor(range > 0 ? range / Math.max(1, intervals) : 1, unit)
  const below = Math.ceil(clean(-bottom / step))
  const above = Math.max(below > 0 ? 0 : 1, Math.ceil(clean(top / step)))
  return Array.from({ length: below + above + 1 }, (_, i) => clean((i - below) * step))
}

/**
 * The span of every number `values` draw, zero always inside it: `{ min: 0, max: 0 }` when none
 * draws one. A lower bound counts with its bound, an unknown value not at all.
 */
export function spanOf(values: Iterable<Count>): Span {
  const span = { min: 0, max: 0 }
  for (const value of values) {
    const n = boundOf(value)
    if (n !== null && n > span.max) span.max = n
    if (n !== null && n < span.min) span.min = n
  }
  return span
}
