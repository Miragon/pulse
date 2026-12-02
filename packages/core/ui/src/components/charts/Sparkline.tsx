import { useCallback, useEffect, useState, type PointerEvent } from "react"
import type { Count } from "../../format/index.js"
import { cn } from "../../lib/utils.js"
import { crisp, linePath, scaleY, slots, type Slots } from "./chart-layout.js"
import { ChartTable, SparklineTooltip, type TipAnchor, useChartWidth } from "./chart-parts.js"
import { DOT_FILL, LINE_STROKE, LINE_WIDTH, PLOT, type SlottedSeries } from "./chart-series.js"
import type { ChartPoint, ChartUnit } from "../../format/chart-types.js"
import { BoundMarks } from "./bound-arrows.js"
import { isAtLeast, sparkArrow, sparkTop } from "./bound-marks.js"
import { boundOf, spanOf } from "./chart-values.js"

/** One point of a sparkline: a bucket of time and its value. */
export interface SparklinePoint {
  /** Unique among the line's points. */
  key: string
  /** The point's name in its tooltip and its row in the table, formatted by you (`formatDate`). */
  label: string
  value: Count
}

export interface SparklineProps {
  /**
   * What the line counts ("Started per day, last 14 days"): the caption of its table and the
   * head of the table's value column.
   */
  label: string
  /** What the points are ("Day"): the head of the table's first column. */
  categoryLabel: string
  /** The points, oldest first, one per bucket. */
  points: readonly SparklinePoint[]
  /** What the values are; default counts. */
  unit?: ChartUnit
  /** The line's height in px, default 24. */
  height?: number
  /** Its width: 112 px by default (`w-28`), `w-full` to fill a block. */
  className?: string
}

/** The one key a sparkline's points keep their value under. */
const VALUE = "value"

/** A dot's room inside the line's box: its radius and its ring, so none is cut at an edge. */
const INSET = 5

/** The points as the chart parts read them: one series under one key. */
function asChartPoints(points: readonly SparklinePoint[]): ChartPoint[] {
  return points.map((p) => ({ key: p.key, label: p.label, values: { [VALUE]: p.value } }))
}

/** The latest point that has a value, -1 when none has. */
function latestOf(at: readonly unknown[]): number {
  for (let i = at.length - 1; i >= 0; i--) if (at[i] !== null) return i
  return -1
}

/**
 * Whether the line sits inside a control (a clickable KPI tile is a button): its table would join
 * the control's name there, which the tile's own figure gives, so the table is left out.
 */
function useInsideControl() {
  const [inside, setInside] = useState(false)
  const attach = useCallback((node: HTMLElement | null) => {
    if (node) setInside(node.parentElement?.closest("button, a[href], [role='button']") != null)
  }, [])
  return [attach, inside] as const
}

/**
 * Where each value sits in the line's box, `null` where it has none: zero at the line's foot or
 * between its values, room above for a dot and for a lower bound's arrow (`sparkTop`).
 */
function sparkPositions(values: readonly Count[], geometry: Slots, height: number) {
  const span = spanOf(values)
  const foot = height - INSET
  const y = scaleY(span, foot, foot - sparkTop(values, span, foot, INSET))
  const at = values.map((value, i) => {
    const n = boundOf(value)
    return n === null ? null : { x: geometry.center(i), y: y(n) }
  })
  return { span, y, at }
}

/**
 * The line in its box: the ramp's first step on an axis that holds zero, a small arrow up from a
 * lower bound's point, a dot on the hovered value or else the latest, over an arrow's foot. A line
 * that falls below zero draws its zero line, the plots' stronger hairline, so a value under it
 * reads as one; a line of counts keeps zero at its foot and no line.
 */
function SparklineSvg({
  width,
  height,
  geometry,
  values,
  active,
}: {
  width: number
  height: number
  geometry: Slots
  values: readonly Count[]
  active: number | null
}) {
  const { span, y, at } = sparkPositions(values, geometry, height)
  const arrows = values.flatMap((value, i) => {
    const p = at[i]
    return p && isAtLeast(value) ? [sparkArrow(p.x, p.y)] : []
  })
  const dot = at[active ?? latestOf(at)] ?? null
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      className="block max-w-full overflow-visible forced-colors:forced-color-adjust-none"
    >
      {span.min < 0 && (
        <line x1={0} x2={width} y1={crisp(y(0))} y2={crisp(y(0))} className={PLOT.zero} />
      )}
      <path
        data-slot="chart-mark"
        data-series="first"
        d={linePath(at)}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(LINE_STROKE.first, LINE_WIDTH)}
      />
      <BoundMarks arrows={arrows} />
      {dot && (
        <circle
          data-slot="chart-dot"
          cx={dot.x}
          cy={dot.y}
          r={3}
          className={cn(DOT_FILL.first, PLOT.ring)}
        />
      )}
    </svg>
  )
}

/** The point the pointer is on and where the line lies in the window, for the tooltip. */
interface Hover {
  index: number
  anchor: TipAnchor
}

/** A scroll moves the line from under its tooltip, which is placed in the window: it closes. */
function useCloseOnScroll(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    window.addEventListener("scroll", close, true)
    return () => window.removeEventListener("scroll", close, true)
  }, [open, close])
}

/**
 * The point under the pointer (moved over or pressed) on the line's slots, and where the line
 * lies in the window; none before the line is measured, after it is left or the page scrolls.
 */
function useSparklineHover(geometry: Slots | null) {
  const [hover, setHover] = useState<Hover | null>(null)
  const close = useCallback(() => setHover(null), [])
  useCloseOnScroll(hover !== null, close)
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!geometry) return
    const box = event.currentTarget.getBoundingClientRect()
    setHover({
      index: geometry.indexAt(event.clientX - box.left),
      anchor: { left: box.left, top: box.top, bottom: box.bottom },
    })
  }
  return { hover, active: hover?.index ?? null, close, onPointerMove }
}

/**
 * A trend in a line, for a `KpiGrid` cell's `trend` beside its figure: the ramp's first step on
 * an axis that holds zero, no grid and no labels, a dot on the latest value; a line that falls
 * below zero draws a zero line, a value under it below the line; a lower bound takes a small arrow
 * up from its point, inside the box, which keeps room for it only where it needs it (over its
 * point in a line under 14 px tall, too short for that room). Hovering it (pressing it on touch)
 * shows a point's figure above the line, placed in the window so the tile's clipping frame never
 * cuts it; a screen reader reads it as its table (left out inside a button, whose own words name
 * it). 112 px wide by default and never wider than its box.
 */
export function Sparkline({
  label,
  categoryLabel,
  points,
  unit = "count",
  height = 24,
  className,
}: SparklineProps) {
  const [measure, width] = useChartWidth()
  const [mark, insideControl] = useInsideControl()
  const geometry = width ? slots(points.length, INSET, width - INSET) : null
  const { hover, active, close, onPointerMove } = useSparklineHover(geometry)
  const chartPoints = asChartPoints(points)
  const series: SlottedSeries[] = [{ key: VALUE, label, slot: "first" }]
  const hovered = active === null ? undefined : chartPoints[active]
  return (
    <span
      ref={mark}
      data-slot="sparkline"
      className={cn("relative inline-block w-28 max-w-full align-middle", className)}
    >
      <span
        ref={measure}
        className="block"
        style={{ height }}
        onPointerDown={onPointerMove}
        onPointerMove={onPointerMove}
        onPointerLeave={close}
      >
        {width && geometry && (
          <SparklineSvg
            width={width}
            height={height}
            geometry={geometry}
            values={points.map((p) => p.value)}
            active={active}
          />
        )}
      </span>
      {hovered && hover && (
        <SparklineTooltip point={hovered} series={series} unit={unit} anchor={hover.anchor} />
      )}
      <ChartTable
        label={label}
        categoryLabel={categoryLabel}
        series={series}
        points={chartPoints}
        unit={unit}
        hidden={insideControl}
      />
    </span>
  )
}
