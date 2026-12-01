import type { ChartPoint } from "./chart-types.js"
import type { Count } from "./numbers.js"

/**
 * A chart's data from rows the kit did not shape (a tool's answer of any MCP server): each value
 * a `Count` the charts draw as it is, so a value the source does not know stays unknown.
 */

/** A finite number: never `NaN` or an infinity, and never a string, however it reads. */
const isFiniteNumber = (value: unknown): value is number => Number.isFinite(value)

/**
 * A figure as a chart writes it: a negative zero (a server's `-0.0`, which `JSON.parse` keeps) is
 * 0, so no count reads "-0" or "≥ -0".
 */
const figureOf = (value: number): number => (value === 0 ? 0 : value)

/**
 * A value as a chart draws it: a finite number as it is (a negative zero as 0), a lower bound
 * `{ atLeast }` of a finite number as a lower bound, and anything else unknown (`null`): a
 * missing field, `null`, a string such as `"12"`, `NaN`, an infinity, a boolean or an object of
 * another shape. Never `Number(x)`, which reads `null`, `""` and `false` as a 0 and `"12"` as 12:
 * an unknown value draws nothing and reads `—`, never a 0 that reads as fact.
 */
export function chartValueOf(value: unknown): Count {
  if (isFiniteNumber(value)) return figureOf(value)
  if (typeof value !== "object" || value === null) return null
  const { atLeast } = value as { atLeast?: unknown }
  return isFiniteNumber(atLeast) ? { atLeast: figureOf(atLeast) } : null
}

/** How {@link chartPointsOf} reads each row: its index is its place among the rows. */
export interface ChartPointsOptions<Row> {
  /** The point's key, unique among the chart's points (a day's start, a category's id). */
  key: (row: Row, index: number) => string
  /** Its label on the axis, short and formatted through the kit's formatters (`formatDate`). */
  label: (row: Row, index: number) => string
  /** The point in full for its tooltip and its table row; none (`undefined`) keeps the label. */
  description?: (row: Row, index: number) => string | undefined
  /** Each series' value by its key, as the row holds it: {@link chartValueOf} reads each. */
  values: (row: Row, index: number) => Readonly<Record<string, unknown>>
}

/**
 * The points of a `BarChart` or a `LineChart`, one per row in the rows' order, each value through
 * {@link chartValueOf}: a value the row does not know is unknown, never a 0. The rows are never
 * summed, averaged or sorted here: the chart shows what the source says.
 */
export function chartPointsOf<Row>(
  rows: readonly Row[],
  options: ChartPointsOptions<Row>,
): ChartPoint[] {
  return rows.map((row, index) => {
    const values = Object.entries(options.values(row, index)).map(
      ([key, value]) => [key, chartValueOf(value)] as const,
    )
    const description = options.description?.(row, index)
    return {
      key: options.key(row, index),
      label: options.label(row, index),
      ...(description === undefined ? {} : { description }),
      values: Object.fromEntries(values),
    }
  })
}
