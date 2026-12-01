import type { ChartSeries } from "../../format/chart-types.js"
import { PLOT_TOP } from "./chart-layout.js"
import { POINT_AXIS } from "./chart-parts.js"
import { RING_ROOM, rowStepOf } from "./heat-layout.js"

/** The plot's height in px where a `BarChart` or a `LineChart` names none. */
export const PLOT_HEIGHT = 160

/** The labels' size at the browser's default 16 px root: the small step's 13 px. */
const LABEL_PX = 13
/** The legend's line: the small step's 13 px at its line height of 1.5. */
const LEGEND_LINE = LABEL_PX * 1.5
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

/** What a heat grid's room depends on: how many rows it draws. */
export interface HeatGridSkeletonOptions {
  /** The rows the grid draws, as many as its `rows` holds (seven for the days of a week). */
  rows: number
}

/**
 * The room in px a `HeatGrid` takes once it draws: its legend's line, the rows of 24 px each with
 * the room of the active cell's ring above them, and the column labels under them; a grid without
 * rows draws no legend. Its height never follows its width, so the skeleton holds it exactly at
 * any width; where a narrow view wraps the legend, it adds a line, and a reader's larger font
 * setting grows the labels and the rows with them, as {@link chartSkeletonHeight} says.
 */
export function heatGridSkeletonHeight({ rows }: HeatGridSkeletonOptions): number {
  const count = Math.max(0, Math.floor(rows))
  const legend = count > 0 ? LEGEND_LINE + LEGEND_GAP : 0
  return Math.ceil(legend + RING_ROOM + count * rowStepOf(LABEL_PX) + POINT_AXIS)
}
