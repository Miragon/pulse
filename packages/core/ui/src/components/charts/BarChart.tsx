import { useMemo } from "react"
import { barFromZero, barSlot, scaleY, type Slots } from "./chart-layout.js"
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
import { barBoxes, barMarks } from "./reference-marks.js"
import { BoundMarks } from "./bound-arrows.js"
import { arrowBox, barBounds, footRoom } from "./bound-marks.js"
import { BAR_FILL, PLOT, type SlottedSeries } from "./chart-series.js"
import { stackGroups, type StackGroup } from "./chart-stack.js"
import type { ChartPoint, ChartStack } from "../../format/chart-types.js"
import { boundOf } from "./chart-values.js"

export interface BarChartProps extends CartesianChartProps {
  /**
   * One or two series on the blue ramp, told apart by lightness and by their place in each
   * group, and any incident series in the danger tone, or the page's one alarm series instead. A
   * third series on the ramp, or an alarm beside another red series, throws.
   */
  series: CartesianChartProps["series"]
  /**
   * Stacks the series on the ramp as the parts of one whole, which you declare disjoint and
   * name (`{ label: "Ended" }` over completed and cancelled): one bar a point as tall as its
   * whole, the first series from the zero line and the second on it, 2 px of the surface between
   * them where a point has 6 px; an incident or alarm series a bar of its own beside the stack,
   * never a part. The tooltip and the table name each part
   * and the whole after them, exact only while every part is: "at least" while a part is a lower
   * bound, unknown while a part is, and then the stack draws nothing. Counts only: another
   * `unit`, a part below zero or a stack without its `label` throws.
   */
  stack?: ChartStack
}

/**
 * The bars of one point, side by side in their series' order, each from the zero line: up for a
 * value above zero, down for one below it, in its series' slot either way.
 */
function BarGroup({
  point,
  index,
  series,
  geometry,
  y,
}: {
  point: ChartPoint
  index: number
  series: readonly SlottedSeries[]
  geometry: Slots
  y: (value: number) => number
}) {
  const bar = barSlot(geometry.step, series.length)
  const start = geometry.left + index * geometry.step + bar.offset
  return (
    <g>
      {series.map((s, j) => {
        const n = boundOf(point.values[s.key] ?? null)
        if (n === null || n === 0) return null
        return (
          <path
            key={s.key}
            data-slot="chart-mark"
            data-series={s.slot}
            d={barFromZero(start + j * (bar.width + bar.gap), bar.width, n, y)}
            className={BAR_FILL[s.slot]}
          />
        )
      })}
    </g>
  )
}

/**
 * The marks of one point of a stacked chart: its stack's parts, the first on the zero line, each
 * in its series' slot (the second hollow under forced colours), and the red bars beside it.
 */
function StackBars({ group }: { group: StackGroup }) {
  return (
    <g>
      {[...group.parts, ...group.beside].map((mark) => (
        <path
          key={mark.key}
          data-slot="chart-mark"
          data-series={mark.slot}
          d={mark.d}
          className={BAR_FILL[mark.slot]}
        />
      ))}
    </g>
  )
}

/** What a bar plot's bars are drawn from: its ticks, its stack, its points, series and slots. */
type BarData = Pick<PlotProps, "ticks" | "stack" | "points" | "series" | "geometry">

/**
 * The bars on a plot from `foot` `height` px up: its scale, a stacked chart's groups, the arrows
 * of its lower bounds, and whether a bar or an arrow comes into a box (the reference words'
 * `marks`).
 */
function barsOn({ ticks, stack, points, series, geometry }: BarData, foot: number, height: number) {
  const y = scaleY(axisSpan(ticks), foot, height)
  const groups = stack ? stackGroups(stack, points, geometry, y) : null
  const arrows = groups
    ? groups.flatMap((group) => group.bounds)
    : barBounds(points, series, geometry, y)
  const boxes = groups
    ? groups.flatMap((group) => group.boxes)
    : barBoxes(points, series, geometry, y)
  return { y, groups, arrows, marks: barMarks([...boxes, ...arrows.map(arrowBox)]) }
}

/**
 * The drawing: the hovered group's band, the grid, the bars (a stack and the bars beside it per
 * point where the chart stacks), a lower bound's arrow over its bar or its stack where the bar
 * takes one, the reference lines over them with their words, the point labels. Where an arrow
 * stands under a bar's end past the lowest tick's line, the plot keeps that room under the line
 * (`footRoom`, at most half its height), so the arrow never runs into the point labels, and none
 * where no arrow needs it; in a group, the largest room any of its plots keeps
 * ({@link usePlotRoom}). Its bars are kept while its scale and data stay, so a step of the keys
 * moves the band alone.
 */
function BarPlot(props: PlotProps) {
  const { width, height, foot, total, geometry, ticks, tickLabels, active, stack } = props
  const { points, series } = props
  const drawn = useMemo(
    () => barsOn({ ticks, stack, points, series, geometry }, foot, height),
    [ticks, stack, points, series, geometry, foot, height],
  )
  const room = usePlotRoom(Math.min(footRoom(drawn.arrows, foot), height / 2))
  const { y, groups, arrows, marks } = useMemo(
    () =>
      room > 0
        ? barsOn({ ticks, stack, points, series, geometry }, foot - room, height - room)
        : drawn,
    [drawn, room, ticks, stack, points, series, geometry, foot, height],
  )
  const placed = usePlacedReferences(props, y, marks)
  return (
    <PlotSvg width={width} total={total}>
      {active !== null && (
        <rect
          data-slot="chart-band"
          x={geometry.left + active * geometry.step}
          y={foot - height}
          width={geometry.step}
          height={height}
          className={PLOT.band}
        />
      )}
      <ValueAxis ticks={ticks} labels={tickLabels} y={y} left={geometry.left} right={width} />
      {props.points.map((point, index) => {
        const group = groups?.[index]
        if (group) return <StackBars key={point.key} group={group} />
        return (
          <BarGroup
            key={point.key}
            point={point}
            index={index}
            series={props.series}
            geometry={geometry}
            y={y}
          />
        )
      })}
      <BoundMarks arrows={arrows} />
      <ReferenceMarks placed={placed} left={geometry.left} right={width} />
      <PointAxis placed={props.placed} points={props.points} y={total - 6} />
    </PlotSvg>
  )
}

/**
 * Bars over days or categories in the Pulse look, grouped by point, on a fixed axis that holds
 * zero: started and ended per day, say. Each bar grows from the zero line, up for a value above
 * zero and down for one below it, a pixel past the line at least, at most 24 px wide with its
 * data end rounded and 2 px of the surface between the bars of a group; a value of 0 draws no
 * bar, a lower bound draws to its bound with an arrow up from its end where the bar is 11 px wide
 * or more, a value nobody read draws nothing (the tooltip and the table say which). With a `stack` the series on the ramp stack as
 * the parts of one whole. The axis keeps the labels that fit, the latest always. The plot is one
 * tab stop: hovering a group, or the arrow keys on it, shows the group's figures in a tooltip. A
 * legend names two series or more; a screen reader reads the chart as its table. It fills its
 * container's width, measured, and never runs past it.
 */
export function BarChart(props: BarChartProps) {
  return <CartesianChart name="BarChart" variant="bar" Plot={BarPlot} {...props} />
}
