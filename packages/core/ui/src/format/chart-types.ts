import type { Count } from "./numbers.js"

/**
 * A number of the page's own, written by `Intl.NumberFormat` in the view's locale: plain
 * (`"decimal"`, the default), money (`"currency"` with an ISO 4217 `currency` such as `"EUR"`)
 * or a measure (`"unit"` with a unit `Intl` knows such as `"kilobyte"` or
 * `"kilometer-per-hour"`, and its `unitDisplay`), in at most `maximumFractionDigits` digits (the
 * style's own by default: 2 for euros, 0 for yen, 3 for a decimal). Never Intl's `percent`
 * style, which reads 0.037 as 3.7 %: a percentage is the unit `"percent"`.
 */
export interface ChartNumberFormat {
  style?: "decimal" | "currency" | "unit"
  currency?: string
  unit?: string
  unitDisplay?: "short" | "narrow" | "long"
  maximumFractionDigits?: number
}

/**
 * What a chart's numbers are: counts (the default, `Count`: exact, a lower bound `{ atLeast }`,
 * unknown `null`), durations in milliseconds, percent units (3.7 is 3.7 %), or a number of the
 * page's own (`{ number: { style: "currency", currency: "EUR" } }`). The unit picks the kit
 * formatter that writes the axis, the tooltip, the table and the spoken words, so all four write
 * the same figure.
 */
export type ChartUnit = "count" | "duration" | "percent" | { number: ChartNumberFormat }

/** One series of a `BarChart` or a `LineChart`. */
export interface ChartSeries {
  /** The key of this series' value in each point's `values`. */
  key: string
  /** Its name in the legend, the tooltip and the head of its column in the table. */
  label: string
  /**
   * The one red a chart draws, in the danger tone: `"incident"` for open incidents, `"alarm"`
   * for the page's own alarm (late shipments, a breached SLA; owner decision K3 of #768), named by
   * its `label` in the page's words. A chart draws one alarm series, never beside an incident
   * series, and throws on either. Every other series takes the next step of the blue ramp
   * (`--chart-1`, `--chart-2`).
   */
  kind?: "incident" | "alarm"
}

/**
 * A target or a limit the values of a `BarChart` or a `LineChart` are read against: a neutral
 * dashed line across the plot with its words on it ("Target: 500") and a row of the chart's
 * table, never in the legend. Its value is a finite number in the chart's `unit`, never a lower
 * bound or unknown: a line where nobody knows the value would read as fact, so a chart refuses
 * one (a type here, a thrown error for a page without types).
 */
export interface ChartReference {
  /** Where the line lies, in the chart's `unit` (milliseconds for durations, 3.7 for 3.7 %). */
  value: number
  /** What it is ("Target", "Limit"): its words before the value, on the plot and in the table. */
  label: string
}

/**
 * The values a `BarChart`'s or a `LineChart`'s value axis spans at least, in the chart's `unit`:
 * from `min` (0 by default, never above it, so a bar always grows from the zero line) to `max` (0
 * or more). The axis runs in round steps over the domain, the values and the references together,
 * so a value past the domain widens the axis and is never cut off. Charts of one unit and one
 * height whose values stay inside one domain draw one value axis, equal values equally tall:
 * `ChartGroup` gives its charts of one unit the domain of them all.
 */
export interface ChartDomain {
  /** The highest value the axis reaches at least: 0 or more. */
  max: number
  /** The lowest value it reaches at least: 0 or less, default 0. */
  min?: number
}

/**
 * The whole a `BarChart`'s series on the ramp are parts of, which stacks them: one bar a point,
 * the first series from the zero line and the second on it. Passing it declares the parts
 * disjoint parts of one whole, counted: nothing counted in both, so their sum is the whole ("Ended"
 * of completed and cancelled). An incident series is never a part, since an instance with an
 * incident is one of the running too: it draws as a bar of its own beside the stack, and so does
 * a page's alarm series.
 */
export interface ChartStack {
  /** The whole's name: its column of the table and its line in the tooltip, after the parts. */
  label: string
}

/** One point on a chart's axis: a bucket of time (a day, an hour) or a category. */
export interface ChartPoint {
  /** Unique among the chart's points. */
  key: string
  /**
   * The point's label on the axis, short and formatted by you through the kit's formatters
   * (`formatDate`, `formatTime`). Labels that would collide are left out of the axis, the last
   * one always kept; the tooltip and the table name every point.
   */
  label: string
  /** The point in full, for its tooltip and its row in the table; default its label. */
  description?: string
  /** One value per series key; a missing key is an unknown value (`null`), never a 0. */
  values: Readonly<Record<string, Count>>
}

/**
 * One column of a `HeatGrid`: an hour of the day, a weekday, a version. The grid's rows are
 * `ChartPoint`s whose `values` hold one value per column key (`chartPointsOf` builds them from a
 * tool's answer), so a cell is the value of a row at a column.
 */
export interface HeatGridColumn {
  /** The key of this column's value in each row's `values`. */
  key: string
  /**
   * Its label under the grid, short and formatted by you through the kit's formatters
   * (`formatTime`). Labels that would collide are left out, the last one always kept; the tooltip
   * and the table name every column.
   */
  label: string
  /** The column in full, for a cell's tooltip and its column's head in the table; default its label. */
  description?: string
}

/**
 * One day of a `HeatCalendar`: its date as the page counted it (`2026-03-14`, ISO 8601 with no
 * time and no zone, so no time zone moves it to another day) and its value, a `Count` that
 * `chartValueOf` reads from a tool's answer.
 */
export interface HeatCalendarDay {
  /** The day's date, `YYYY-MM-DD`; anything else, an instant too, throws. */
  date: string
  value: Count
}
