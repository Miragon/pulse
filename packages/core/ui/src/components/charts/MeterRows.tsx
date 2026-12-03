import type { ReactNode } from "react"
import { chartValueOf, type Count } from "../../format/index.js"
import type { ChartUnit } from "../../format/chart-types.js"
import { NBSP } from "../../format/locale.js"
import { cn } from "../../lib/utils.js"
import { useUiLocale, useUiMessages } from "../../locale/locale-provider.js"
import { isRedKind, rampSeriesFindings } from "../../format/ramp-series.js"
import { METER_FILL } from "./chart-series.js"
import { boundOf, percentText, valueText } from "./chart-values.js"

/** One row of `MeterRows`: a part of the whole and its count. */
export interface MeterRow {
  /** Unique among the rows. */
  key: string
  /** The part's name (an end event, a step of a funnel). */
  label: ReactNode
  /**
   * The part's count, or its value in the meter's `unit`: exact, a lower bound `{ atLeast }` or
   * unknown (`null`, no bar). A meter shows parts of a whole, values of 0 or more: a part below
   * zero shows its figure, no bar and no share, and the rows say no share at all.
   */
  value: Count
  /**
   * Paints the bar in the danger tone: `"incident"` for open incidents, `"alarm"` for the page's
   * own alarm (late shipments), one alarm row and never beside an incident row, as a chart's
   * series. Default the blue ramp.
   */
  kind?: "incident" | "alarm"
}

export interface MeterRowsProps {
  /** Names the list (its accessible name). */
  label: string
  rows: readonly MeterRow[]
  /**
   * The whole each share is of: the first step of a funnel, all instances that ended. A count
   * like the rows': exact, a lower bound `{ atLeast }` or unknown (`null`). Default the sum of
   * the rows' counts (the parts of one whole), exact only while every row is. A whole below zero
   * has no share either.
   */
  total?: Count
  /**
   * What the rows' values are, as a chart's `unit`: counts (the default), durations in
   * milliseconds (the time each step took of the whole) or a number of the page's own (the
   * revenue each region brought of all of it). Never `"percent"`, which throws: the shares are
   * the meter's percentages already.
   */
  unit?: Exclude<ChartUnit, "percent">
  className?: string
}

/** The whole the rows are measured against, and whether their shares of it are known. */
interface Whole {
  /** What a full bar stands for. */
  n: number
  /** The shares are known: the whole is exact. Else the bars compare the rows. */
  shares: boolean
}

const isExact = (value: Count): value is number =>
  typeof value === "number" && Number.isFinite(value)

/** A part or a whole below zero, a lower bound by its bound: no part of a whole. */
const belowZero = (value: Count): boolean => (boundOf(value) ?? 0) < 0

/**
 * An exact whole measures shares; a whole that is a lower bound or unknown (an explicit one, or
 * the sum of rows one of which is) has no share that holds, so the bars compare the rows, the
 * largest a full bar, and no row says a share. Nor does a whole while a part or the whole is
 * below zero: such rows are no parts of one, and a share of them would be drawn wrong.
 */
function wholeOf(rows: readonly MeterRow[], total: Count | undefined): Whole {
  const compared = (): Whole => ({
    n: rows.reduce((max, row) => Math.max(max, boundOf(row.value) ?? 0), 0),
    shares: false,
  })
  if (belowZero(total) || rows.some((row) => belowZero(row.value))) return compared()
  if (total === undefined && rows.every((row) => isExact(row.value))) {
    return { n: rows.reduce((sum, row) => sum + (boundOf(row.value) ?? 0), 0), shares: true }
  }
  if (total !== undefined && isExact(total)) return { n: total, shares: true }
  return compared()
}

/** A share in percent: a decimal below 10 %, more where a part would read as 0 % or as all. */
function shareText(share: number): string {
  const percent = share * 100
  return percentText(percent, percent < 10 ? 1 : 0)
}

/**
 * A row's share of an exact whole, on screen and in words: a lower bound's share is one too
 * (`≥ 40%`, "at least 40%"), an unknown count has none.
 */
function ShareText({ value, share }: { value: Count; share: number }) {
  const words = useUiMessages().count
  const text = shareText(share)
  const className = "text-muted-foreground min-w-10 text-right"
  if (isExact(value)) return <span className={className}>{text}</span>
  return (
    <span className={className}>
      <span aria-hidden="true">{`≥${NBSP}${text}`}</span>
      <span className="sr-only">{words.atLeast({ count: text })}</span>
    </span>
  )
}

/**
 * One row: its name, its figure in the meter's unit and its share on one line, the bar under
 * them. A negative zero reads 0 (`chartValueOf`); a value below zero draws no bar.
 */
function MeterRowView({ row, whole, unit }: { row: MeterRow; whole: Whole; unit: ChartUnit }) {
  const text = valueText(row.value, unit, useUiMessages(), useUiLocale())
  const value = chartValueOf(row.value)
  const n = boundOf(value)
  const fill = n !== null && whole.n > 0 ? n / whole.n : null
  return (
    <li data-slot="meter-row" className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="min-w-0 break-words">{row.label}</span>
        <span className="flex flex-none items-baseline gap-2 tabular-nums">
          <span aria-hidden="true" className="text-foreground">
            {text.shown}
          </span>
          <span className="sr-only">{text.spoken}</span>
          {whole.shares && fill !== null && <ShareText value={value} share={fill} />}
        </span>
      </div>
      <div
        aria-hidden="true"
        data-slot="meter-track"
        className="bg-muted rounded-pill h-2 overflow-hidden"
      >
        {fill !== null && fill > 0 && (
          <div
            data-slot="meter-fill"
            className={cn(
              "rounded-pill h-full",
              METER_FILL[isRedKind(row.kind) ? "danger" : "first"],
            )}
            style={{ width: `${String(Math.min(1, fill) * 100)}%` }}
          />
        )}
      </div>
    </li>
  )
}

/**
 * The meter's unit, refused where it is `"percent"`, which a page without types can pass: its
 * figures would read as shares beside the shares.
 */
function meterUnit(unit: ChartUnit): ChartUnit {
  if (unit !== "percent") return unit
  throw new RangeError(`MeterRows' unit is "count", "duration" or { number }, never "percent".`)
}

/**
 * The rows as a chart's series hold them: the page's alarm alone in red, never beside an incident
 * row or a second alarm, in the words of the ramp check (`rampSeriesFindings`, the rule's one
 * home). A meter's rows take no ramp limit: each is the first step, named by its words.
 */
function checkRed(rows: readonly MeterRow[]): void {
  const series = rows.map(({ key, kind }) => ({ key, label: key, kind }))
  const red = rampSeriesFindings(series, "MeterRows").find((finding) => finding.rule === "red")
  if (red) throw new RangeError(red.message)
}

/**
 * Shares of a whole, one row per part, for funnels and outcomes: the part's name, its count
 * and its share on one line, a bar of that share under them on the blue ramp over a quiet track,
 * an incident row's or the page's alarm row's in red, the alarm never beside another red row, and
 * a row of a kind no meter knows on the ramp. The figures are the rows' text, so a screen reader
 * reads the list as it is (a lower bound and an unknown count in words) and needs no tooltip or
 * table; the bars are their picture. A share above the whole fills its bar and says its percentage; a lower
 * bound's share is one too (`≥ 40%`), and no part reads as 0 % or as all unless it is. A whole
 * that is not exact (a lower bound, unknown, or the sum of rows one of which is) has no share
 * that holds: the rows say none, and the bars compare them, the largest a full bar. Nor has a
 * meter with a row or a whole below zero, which is no part of one: such a row shows its figure
 * and no bar, on the page, never a share drawn wrong. A value that can fall below zero draws in a
 * `BarChart`, under its zero line. The figures are counts, or durations or a number of the page's
 * own in its `unit`, an unknown one then "no value" in words; a `unit` of `"percent"` throws.
 */
export function MeterRows({ label, rows, total, unit = "count", className }: MeterRowsProps) {
  const rowUnit = meterUnit(unit)
  checkRed(rows)
  const whole = wholeOf(rows, total)
  return (
    <ul
      aria-label={label}
      data-slot="meter-rows"
      className={cn("text-dense m-0 flex min-w-0 list-none flex-col gap-3 p-0", className)}
    >
      {rows.map((row) => (
        <MeterRowView key={row.key} row={row} whole={whole} unit={rowUnit} />
      ))}
    </ul>
  )
}
