import { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useUiLocale } from "../../locale/locale-provider.js"
import type {
  ChartPoint,
  ChartReference,
  ChartSeries,
  ChartUnit,
} from "../../format/chart-types.js"
import { gutterWidth } from "./chart-layout.js"
import { axisIntervals } from "./chart-parts.js"
import {
  domainOf,
  heightIn,
  ownSpan,
  unitKeyOf,
  widen,
  type GroupedAxis,
  type SharedAxes,
} from "./chart-domain.js"
import { pointsInGroup } from "./chart-point-axis.js"
import type { Figures } from "./chart-stack.js"
import { niceTicks, tickText } from "./chart-values.js"

/**
 * A chart's axes, and what a `ChartGroup` around it shares: the round ticks over the span the
 * chart needs (and, in a group, the span of every chart of its unit), their labels, the plot's
 * height, where the plot starts after the labels, the points the chart lays on the group's one
 * point axis, the room its legend holds and the room its plot keeps under its lowest tick.
 */

/** What a group hands its charts: its height, the shared axes, and how a chart reports its own. */
export interface ChartGroupValue extends SharedAxes {
  /** Every chart's plot height in px. */
  height: number
  /** A chart's axis as it draws it, or `undefined` once it no longer draws. */
  report: (id: string, axis: GroupedAxis | undefined) => void
  /** The largest room any plot of the group keeps under its lowest tick's line, in px. */
  room: number
  /** The room a plot keeps there as it draws, or `undefined` once it no longer draws. */
  reportRoom: (id: string, room: number | undefined) => void
}

/** The group a chart draws in; none outside a `ChartGroup`. */
export const ChartGroupContext = createContext<ChartGroupValue | null>(null)

/**
 * Tells the group what the chart `id` draws, before the browser paints, on every drawing (the
 * group keeps what it holds where nothing changed), so its charts share their axes from their
 * first frame, and takes it back once the chart no longer draws (its section reads again with
 * nothing on screen, or it leaves the page): only what is drawn sets the group's axes.
 */
function useReported<T>(
  report: ((id: string, value: T | undefined) => void) | undefined,
  id: string,
  value: T,
) {
  useLayoutEffect(() => {
    if (report === undefined) return undefined
    return () => report(id, undefined)
  }, [report, id])
  useLayoutEffect(() => {
    report?.(id, value)
  })
}

/**
 * The room a plot keeps under its lowest tick's line, in px: its own `own` (a bar chart's, for
 * the arrows that stand under its bars' ends below zero: `footRoom`) and, in a group, the largest
 * any plot of the group keeps, told to the group before the browser paints as its axis is, and
 * taken back once the plot no longer draws. So every plot of a group draws on one scale, the zero
 * line on one row of each and equal values equally tall, whichever of them holds a lower bound.
 */
export function usePlotRoom(own: number): number {
  const group = useContext(ChartGroupContext)
  const id = useId()
  useReported(group?.reportRoom, id, own)
  return Math.max(own, group?.room ?? 0)
}

/**
 * The points of the chart `id` on its group's one point axis, a point another chart has and it
 * lacks drawn as unknown, so a day stands at one place in each chart; its points as they are
 * where they join no order with the earlier charts' and outside a group ({@link pointsInGroup}).
 * Its own stand as it draws them now, never as its group last held them, so points that changed
 * order or keys since are never laid on their old ones.
 */
export function usePointAxis(chart: string, id: string, points: readonly ChartPoint[]) {
  const charts = useContext(ChartGroupContext)?.points
  return useMemo(() => pointsInGroup(chart, charts, id, points), [chart, charts, id, points])
}

/** How far a list's items reach below its top in px: its height, whatever room it holds. */
function extentOf(list: HTMLElement | null): number {
  if (list === null) return 0
  const { top } = list.getBoundingClientRect()
  return Math.max(0, ...[...list.children].map((item) => item.getBoundingClientRect().bottom - top))
}

/**
 * The legend's room in a group: its own height (in a group, measured before the browser paints
 * whenever the chart's width or its series' names change) and the room the group's tallest legend
 * asks of it where that is taller, so every plot of a row starts on one line: a chart without a
 * legend holds that room empty.
 */
export function useLegendRoom(width: number | null, series: readonly ChartSeries[]) {
  const group = useContext(ChartGroupContext)
  const list = useRef<HTMLUListElement>(null)
  const [own, setOwn] = useState(0)
  const grouped = group !== null
  const names = series.map((s) => s.label).join("\n")
  useLayoutEffect(() => {
    if (grouped) setOwn(extentOf(list.current))
  }, [grouped, width, names])
  const shared = group?.legend ?? 0
  return { list, own, room: shared > own ? shared : undefined }
}

/** What a chart's value axis is built from. */
export interface AxisInput {
  chart: string
  /** The chart's id in its group, as its points' ({@link usePointAxis}). */
  id: string
  figures: Figures
  references: readonly ChartReference[]
  unit: ChartUnit
  /** The chart's `height` as the page passed it. */
  height: number | null | undefined
  /** The chart's `domain` as the page passed it: checked here. */
  domain: unknown
  /** The chart's own points, as the page passed them: what it tells its group. */
  points: readonly ChartPoint[]
  /** Its legend's own height in px, 0 without one. */
  legend: number
}

/**
 * The value axis over what a chart draws: round steps over the values its figures span, its
 * references and its domain, zero among them, each tick's label in the chart's unit and the view's
 * locale. In a group the ticks span every chart of its unit too, and the plot starts after the
 * widest labels of the group's charts.
 */
export function useValueAxis(input: AxisInput) {
  const { chart, figures, unit } = input
  const locale = useUiLocale()
  const group = useContext(ChartGroupContext)
  const plot = heightIn(chart, input.height, group?.height)
  const values = figures.points.flatMap((p) => figures.spanned.map((key) => p.values[key] ?? null))
  const own = ownSpan(values, input.references, domainOf(chart, input.domain))
  const key = unitKeyOf(unit)
  const shared = group?.spans.get(key)
  const { min, max } = shared ? widen(own, shared) : own
  const intervals = axisIntervals(plot)
  // One array while the span stays, so what is laid out over the ticks is kept with them.
  const ticks = useMemo(() => niceTicks({ min, max }, unit, intervals), [min, max, unit, intervals])
  const tickLabels = ticks.map((t) => tickText(t, unit, ticks, locale))
  const gutter = gutterWidth(tickLabels)
  const axis = { unit: key, span: own, gutter, points: input.points, legend: input.legend }
  useReported(group?.report, input.id, axis)
  return { ticks, tickLabels, height: plot, left: Math.max(gutter, group?.gutter ?? 0) }
}
