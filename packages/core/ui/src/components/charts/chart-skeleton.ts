import type { ChartSeries } from "../../format/chart-types.js"
import { PLOT_TOP } from "./chart-layout.js"
import { POINT_AXIS } from "./chart-parts.js"

/** The plot's height in px where a `BarChart` or a `LineChart` names none. */
export const PLOT_HEIGHT = 160

/** The legend's line: the small step's 13 px at its line height of 1.5. */
const LEGEND_LINE = 13 * 1.5
/** The gap the chart keeps between its legend and its plot (`gap-2`). */
const LEGEND_GAP = 8

/** What a chart's room depends on: the series and the plot's height the chart gets. */
export interface ChartSkeletonOptions {
  /** The chart's series, the array its `series` takes; from two on, its legend takes a line. */
  series: readonly ChartSeries[]
  /** The plot's height in px, as the chart's `height`; default 160. */
  height?: number
}

/**
 * The room in px a `BarChart` or a `LineChart` takes once it draws: its legend's line where it
 * has two series or more, the plot with the room above it for the top label, and the point axis
 * under it. A section's skeleton holds this height while the first read runs, so nothing jumps
 * once the chart draws. The legend counts as one line; where a narrow view wraps it, it adds one.
 * The room is the browser's default 16 px root's: a reader's larger font setting grows the
 * labels, and with them the legend's line and the room above the plot.
 */
export function chartSkeletonHeight({
  series,
  height = PLOT_HEIGHT,
}: ChartSkeletonOptions): number {
  const legend = series.length >= 2 ? LEGEND_LINE + LEGEND_GAP : 0
  return Math.ceil(legend + PLOT_TOP + height + POINT_AXIS)
}
