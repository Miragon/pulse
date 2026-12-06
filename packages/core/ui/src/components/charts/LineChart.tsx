import { useMemo } from "react"
import { cn } from "../../lib/utils.js"
import { crosshairPath, linePath, scaleY, zeroGap, type Slots } from "./chart-layout.js"
import {
  axisSpan,
  CartesianChart,
  PlotSvg,
  type CartesianChartProps,
  type PlotProps,
} from "./chart-frame.js"
import { usePlotRoom } from "./chart-axis.js"
import { PointAxis, ValueAxis } from "./chart-parts.js"
import { ReferenceMarks, usePlacedReferences } from "./chart-references.js"
import {
  DOT_FILL,
  LINE_DASH,
  LINE_STROKE,
  LINE_WIDTH,
  PLOT,
  type SlottedSeries,
} from "./chart-series.js"
import type { ChartPoint } from "../../format/chart-types.js"
import { BoundMarks } from "./bound-arrows.js"
import { arrowBox, lineBounds } from "./bound-marks.js"
import { boundOf } from "./chart-values.js"
import { wordGaps, type Box } from "./reference-layout.js"
import { barMarks, lineMarks } from "./reference-marks.js"

export interface LineChartProps extends CartesianChartProps {
  /**
   * One or two series on the blue ramp (the second dashed) and any incident series in the
   * danger tone, or the page's one alarm series instead. A third series on the ramp, or an alarm
   * beside another red series, throws.
   */
  series: CartesianChartProps["series"]
}

type At = { x: number; y: number } | null

/** Where each point of a series sits, `null` where it has no value (the line breaks there). */
function positions(
  series: SlottedSeries,
  points: readonly ChartPoint[],
  geometry: Slots,
  y: (value: number) => number,
): At[] {
  return points.map((point, i) => {
    const n = boundOf(point.values[series.key] ?? null)
    return n === null ? null : { x: geometry.center(i), y: y(n) }
  })
}

/** A value with no neighbour that has one: a line cannot draw it, so it is a dot. */
const lone = (at: readonly At[], i: number) => at[i] !== null && !at[i - 1] && !at[i + 1]

/** One series' line, broken at a missing value. */
function SeriesLine({ series, at }: { series: SlottedSeries; at: readonly At[] }) {
  return (
    <g data-slot="chart-mark" data-series={series.slot}>
      <path
        d={linePath(at)}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={LINE_DASH[series.slot]}
        className={cn(LINE_STROKE[series.slot], LINE_WIDTH)}
      />
    </g>
  )
}

/**
 * One series' dots, over every line and every arrow: a dot where a value stands alone, and the
 * hovered point's, drawn over an arrow's foot.
 */
function SeriesDots({
  series,
  at,
  active,
}: {
  series: SlottedSeries
  at: readonly At[]
  active: number | null
}) {
  const hovered = active === null ? null : at[active]
  return (
    <g data-series={series.slot}>
      {at.map((p, i) =>
        p && lone(at, i) && i !== active ? (
          <circle key={i} cx={p.x} cy={p.y} r={4} className={DOT_FILL[series.slot]} />
        ) : null,
      )}
      {hovered && (
        <circle
          data-slot="chart-dot"
          cx={hovered.x}
          cy={hovered.y}
          r={4}
          className={cn(DOT_FILL[series.slot], PLOT.ring)}
        />
      )}
    </g>
  )
}

/** What a line plot's lines are drawn from: its ticks, its series, its points and its slots. */
type LineData = Pick<PlotProps, "ticks" | "series" | "points" | "geometry">

/**
 * A line plot from `foot` `height` px up: its scale, each series' points, the lower bounds' arrows,
 * and whether a line, a dot or an arrow comes into a box (the reference words' `marks`).
 */
function linesOn({ ticks, series, points, geometry }: LineData, foot: number, height: number) {
  const y = scaleY(axisSpan(ticks), foot, height)
  const lines = series.map((s) => ({ series: s, at: positions(s, points, geometry, y) }))
  const arrows = lines.flatMap((line) => lineBounds(line.series, points, line.at))
  const strokes = lineMarks(lines.map((line) => line.at))
  const tips = barMarks(arrows.map(arrowBox))
  return { y, lines, arrows, marks: (box: Box) => strokes(box) || tips(box) }
}

/**
 * The drawing: the grid, the crosshair at the hovered point (broken around the zero line, which
 * takes the same stroke, and around a reference line's words), the lines, the lower bounds' arrows
 * over every line, the dots over the arrows, the reference lines over them with their words, the
 * point labels. In a group the plot keeps the room under its lowest tick's line that a bar chart
 * of the group keeps for its arrows ({@link usePlotRoom}), so its zero line stays on their row. Its
 * lines are kept while its scale and data stay, so a step of the keys moves the crosshair alone.
 */
function LinePlot(props: PlotProps) {
  const { width, height, foot, total, geometry, ticks, tickLabels, active, series, points } = props
  const room = usePlotRoom(0)
  const { y, lines, arrows, marks } = useMemo(
    () => linesOn({ ticks, series, points, geometry }, foot - room, height - room),
    [ticks, series, points, geometry, foot, height, room],
  )
  const placed = usePlacedReferences(props, y, marks)
  const crosshair = active === null ? null : Math.round(geometry.center(active)) + 0.5
  return (
    <PlotSvg width={width} total={total}>
      <ValueAxis ticks={ticks} labels={tickLabels} y={y} left={geometry.left} right={width} />
      {crosshair !== null && (
        <path
          data-slot="chart-crosshair"
          d={crosshairPath(crosshair, { top: foot - height, bottom: foot - room }, [
            zeroGap(y(0)),
            ...wordGaps(placed, crosshair),
          ])}
          className={PLOT.crosshair}
        />
      )}
      {lines.map((line) => (
        <SeriesLine key={line.series.key} series={line.series} at={line.at} />
      ))}
      <BoundMarks arrows={arrows} />
      {lines.map((line) => (
        <SeriesDots key={line.series.key} series={line.series} at={line.at} active={active} />
      ))}
      <ReferenceMarks placed={placed} left={geometry.left} right={width} />
      <PointAxis placed={props.placed} points={points} y={total - 6} />
    </PlotSvg>
  )
}

/**
 * Series over time in the Pulse look, on a fixed axis that holds zero: a 2 px line per series,
 * the second dashed, broken where a point has no value, crossing the zero line where a value
 * falls below it, an arrow up from a lower bound's point. The plot is one tab stop: the pointer,
 * or the arrow keys on it, move a crosshair that snaps to the nearest point and shows every
 * series' figure there in a tooltip. A legend names two series or more; a screen reader reads the
 * chart as its table. It fills its container's width, measured, and never runs past it.
 */
export function LineChart(props: LineChartProps) {
  // Lines stack nothing, whatever `stack` a page without types passes: it is a bar chart's.
  return (
    <CartesianChart name="LineChart" variant="line" Plot={LinePlot} {...props} stack={undefined} />
  )
}
