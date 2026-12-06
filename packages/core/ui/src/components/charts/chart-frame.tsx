import { useId, useMemo, type ComponentType, type ReactNode } from "react"
import { cn } from "../../lib/utils.js"
import { useLegendRoom, usePointAxis, useValueAxis } from "./chart-axis.js"
import {
  placeLabels,
  plotTop,
  slots,
  type PlacedLabel,
  type Slots,
  type Span,
} from "./chart-layout.js"
import {
  ChartLegend,
  ChartTable,
  ChartTooltip,
  PLOT_TARGET,
  POINT_AXIS,
  useActivePoint,
  useChartWidth,
} from "./chart-parts.js"
import { slotSeries, type SlottedSeries } from "./chart-series.js"
import { figuresOf, stackOf, type Stack } from "./chart-stack.js"
import type {
  ChartDomain,
  ChartPoint,
  ChartReference,
  ChartSeries,
  ChartUnit,
} from "../../format/chart-types.js"
import { referencesOf } from "./reference-check.js"

/** What `BarChart` and `LineChart` take: the same props, a different drawing. */
export interface CartesianChartProps {
  /** Names the chart: the plot's accessible name and the caption of its table. */
  label: string
  /** What the points are ("Day", "Hour"): the head of the table's first column. */
  categoryLabel: string
  series: readonly ChartSeries[]
  /**
   * The points along the axis, in their order (the oldest first). In a `ChartGroup` they lie on
   * the group's one point axis, every chart's points joined by key: a point another chart has
   * and this one lacks draws as unknown here. Points that join no order with those of the charts
   * before it draw as they are, as alone; a key twice throws there.
   */
  points: readonly ChartPoint[]
  /** What the values are; default counts. */
  unit?: ChartUnit
  /**
   * Targets or limits the values are read against, in the chart's `unit`: a neutral dashed line
   * across the plot each, its words on the plot ("Target: 500") and in a row of the table, never
   * in the legend. The axis spans them too. One whose words find no place on the plot it leaves
   * out, its row of the table still naming it. One that is not a finite number with its words
   * throws.
   */
  references?: readonly ChartReference[]
  /**
   * The values the value axis spans at least, `{ max, min }` in the chart's `unit` (`min` 0 or
   * less, default 0, so a bar always grows from the zero line): the axis runs in round steps over
   * the domain, the values and the references, so a value past the domain widens the axis, never
   * cut off. Charts of one unit and height whose values stay inside one domain draw one value
   * axis. A `max` below 0, a `min` above it or an end that is not a finite number throws.
   */
  domain?: ChartDomain
  /**
   * The plot's height in px, default 160; the axis' labels add their line below it. In a
   * `ChartGroup` the group's height, which a chart's own may only repeat: another throws, in a
   * group of one chart too.
   */
  height?: number
  className?: string
}

/** What a drawing gets: the measured width and everything laid out for it. */
export interface PlotProps {
  width: number
  height: number
  /**
   * The plot's foot, the lowest tick's y; the plot runs `height` up from it, under the room the
   * top tick's label takes ({@link plotTop}).
   */
  foot: number
  /** The drawing's full height: the plot and the point axis' line under it. */
  total: number
  geometry: Slots
  ticks: readonly number[]
  tickLabels: readonly string[]
  /** The point labels that fit, the latest always among them. */
  placed: readonly PlacedLabel[]
  series: readonly SlottedSeries[]
  points: readonly ChartPoint[]
  /** A bar chart's stack, its series on the ramp the parts of one whole; none on a line chart. */
  stack: Stack | null
  unit: ChartUnit
  references: readonly ChartReference[]
  /** The labels' size in px, as the page sets them. */
  labelPx: number
  /** The hovered or focused point, if any. */
  active: number | null
}

/** What an axis of `ticks` covers, its lowest tick to its highest: the plot's scale. */
export const axisSpan = (ticks: readonly number[]): Span => ({
  min: ticks[0] ?? 0,
  max: ticks[ticks.length - 1] ?? 0,
})

/** The `<svg>` every drawing is: as wide as measured, never wider than its box. */
export function PlotSvg({
  width,
  total,
  children,
}: {
  width: number
  total: number
  children: ReactNode
}) {
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={total}
      viewBox={`0 0 ${String(width)} ${String(total)}`}
      className="block max-w-full overflow-visible forced-colors:forced-color-adjust-none"
    >
      {children}
    </svg>
  )
}

/**
 * The frame both charts share: the legend, the measured plot as one tab stop with its tooltip,
 * the hidden table; the value axis in round steps over every series' values (a stack's wholes),
 * its references and its domain, zero among its ticks; in a `ChartGroup` over every chart of its
 * unit, the plot after the group's widest labels and under its tallest legend, the points on the
 * group's one point axis; the point labels that fit. The tooltip and the table name a stack's parts
 * and its whole. Before the width is measured (a server render) the plot keeps its height empty,
 * so nothing jumps once it draws.
 */
export function CartesianChart({
  name,
  variant,
  Plot,
  label,
  categoryLabel,
  series,
  points,
  unit = "count",
  references,
  stack,
  domain,
  height,
  className,
}: CartesianChartProps & {
  name: "BarChart" | "LineChart"
  variant: "bar" | "line"
  Plot: ComponentType<PlotProps>
  /** A bar chart's `ChartStack`, as a page passed it: checked here. */
  stack?: unknown
}) {
  // Kept while the page's props stay: a step of the keys re-lays nothing (`usePlacedReferences`).
  const slotted = useMemo(() => slotSeries(name, series), [name, series])
  const id = useId()
  const laid = usePointAxis(name, id, points)
  const figures = useMemo(
    () => figuresOf(name, slotted, laid, stackOf(name, stack, unit, slotted)),
    [name, slotted, laid, stack, unit],
  )
  const lines = referencesOf(name, references)
  const [attach, width, labelPx] = useChartWidth()
  const legend = useLegendRoom(width, slotted)
  const axis = useValueAxis({
    chart: name,
    id,
    figures,
    references: lines,
    unit,
    height,
    domain,
    points,
    legend: legend.own,
  })
  const geometry = useMemo(
    () => (width ? slots(laid.length, axis.left, width) : null),
    [laid.length, axis.left, width],
  )
  const { index, handlers } = useActivePoint(laid.length, (x) => geometry?.indexAt(x) ?? 0)
  const point = index === null ? undefined : figures.points[index]
  const foot = plotTop(labelPx) + axis.height
  const total = foot + POINT_AXIS
  return (
    <div data-slot={`${variant}-chart`} className={cn("flex min-w-0 flex-col gap-2", className)}>
      <ChartLegend series={slotted} variant={variant} list={legend.list} room={legend.room} />
      <div ref={attach} className="relative min-w-0">
        <div
          role="group"
          aria-label={label}
          tabIndex={0}
          className={PLOT_TARGET}
          style={{ height: total }}
          {...handlers}
        >
          {geometry && width && (
            <Plot
              width={width}
              height={axis.height}
              foot={foot}
              total={total}
              geometry={geometry}
              ticks={axis.ticks}
              tickLabels={axis.tickLabels}
              placed={placeLabels(
                laid.map((p) => p.label),
                geometry.center,
                geometry.step,
                0,
                width,
              )}
              series={slotted}
              points={laid}
              stack={figures.stack}
              unit={unit}
              references={lines}
              labelPx={labelPx}
              active={index}
            />
          )}
        </div>
        {geometry && width && point && index !== null && (
          <ChartTooltip
            point={point}
            series={figures.columns}
            unit={unit}
            variant={variant}
            x={geometry.center(index)}
            width={width}
          />
        )}
      </div>
      <ChartTable
        label={label}
        categoryLabel={categoryLabel}
        series={figures.columns}
        points={figures.points}
        unit={unit}
        references={lines}
      />
    </div>
  )
}
