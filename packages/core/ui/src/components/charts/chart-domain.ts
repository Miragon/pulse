import type { Count } from "../../format/index.js"
import type { ChartDomain, ChartUnit } from "../../format/chart-types.js"
import type { Span } from "./chart-layout.js"
import { numberAxisKey, numberFormatOf } from "./chart-number.js"
import { PLOT_HEIGHT } from "./chart-skeleton.js"
import type { AxisPoint } from "./chart-point-axis.js"
import { spanOf } from "./chart-values.js"
import { describeValue } from "./reference-check.js"

/**
 * A chart's value domain and the one value axis a `ChartGroup` gives its charts of one unit: the
 * refusal of a domain or a height a chart cannot draw, the key that tells units apart, the span a
 * chart's own axis needs and the spans of a group's charts. Pure, so the rules are tested without
 * a render.
 */

/** A number a domain can name: finite. */
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n)

/**
 * The span a chart's `domain` asks its axis to reach, none without one (`undefined`, or a page's
 * `null`); a `min` of `null` is none too, as JSON writes none, so 0. A page without types can pass
 * anything, so each domain a chart cannot draw throws a RangeError that names it, which fails the
 * page's section alone: a `max` below zero, a `min` above it (the axis holds zero, so a bar always
 * grows from the zero line, never from a cut-off axis), and an end that is not a finite number (a
 * lower bound `{ atLeast }`, the text `"100"`, `NaN`).
 */
export function domainOf(chart: string, domain: unknown): Span | null {
  if (domain === undefined || domain === null) return null
  const { max, min } = (typeof domain === "object" ? domain : {}) as Partial<
    Record<keyof ChartDomain, unknown>
  >
  const low = min ?? 0
  if (finite(max) && max >= 0 && finite(low) && low <= 0) return { min: low, max }
  throw new RangeError(
    `${chart}'s domain is { max, min }, finite numbers in the chart's unit, max 0 or more and min 0 or less, never ${describeValue(domain)}: the axis holds zero, so a bar always grows from the zero line.`,
  )
}

/**
 * The span a chart's own axis needs: the values it draws (a lower bound at its bound, an unknown
 * value not at all, as `spanOf` counts them), its references' values and its domain, zero always
 * inside it.
 */
export function ownSpan(
  values: readonly Count[],
  references: readonly { value: number }[],
  domain: Span | null,
): Span {
  const ends = domain ? [domain.min, domain.max] : []
  return spanOf([...values, ...references.map((line) => line.value), ...ends])
}

/**
 * Which value axis a unit draws on, so the charts of one key in a group share one: counts,
 * durations and percentages each their own, a number of the page's own by what its axis is
 * written in, its defaults resolved ({@link numberAxisKey}): formats that write alike share one,
 * euros never one with dollars. A unit no chart takes throws, in the words the axis would throw
 * in.
 */
export function unitKeyOf(unit: ChartUnit): string {
  return typeof unit === "string" ? unit : numberAxisKey(numberFormatOf(unit))
}

/** The span over both: the lower of their lows, the higher of their highs. */
export const widen = (a: Span, b: Span): Span => ({
  min: Math.min(a.min, b.min),
  max: Math.max(a.max, b.max),
})

/**
 * What a chart drawn in a group tells it: its unit's key, the span its own axis needs, the width
 * of its value axis' labels with their gap to the plot, its own points (their values unread) and
 * its legend's height in px, 0 without one.
 */
export interface GroupedAxis {
  unit: string
  span: Span
  gutter: number
  points: readonly AxisPoint[]
  legend: number
}

/**
 * What a group gives its charts: per unit, the span of all its charts of that unit (the largest
 * max and the smallest min, each counted as a chart's own axis counts it), the widest gutter of
 * them all, every unit's, so every plot starts at one x, each chart's points by its id in the
 * order the charts came, which each chart joins into the one point axis with its own as it draws
 * them now (`pointsInGroup`), and the tallest legend, so every plot starts on one row.
 */
export interface SharedAxes {
  spans: ReadonlyMap<string, Span>
  gutter: number
  points: ReadonlyMap<string, readonly AxisPoint[]>
  legend: number
}

export function sharedAxesOf(axes: ReadonlyMap<string, GroupedAxis>): SharedAxes {
  const spans = new Map<string, Span>()
  const charts = [...axes.values()]
  for (const axis of charts) {
    const span = spans.get(axis.unit)
    spans.set(axis.unit, span ? widen(span, axis.span) : axis.span)
  }
  return {
    spans,
    gutter: Math.max(0, ...charts.map((axis) => axis.gutter)),
    points: new Map([...axes].map(([id, axis]) => [id, axis.points])),
    legend: Math.max(0, ...charts.map((axis) => axis.legend)),
  }
}

/** What names an axis' points, in their order: two axes alike name them alike. */
const namesOf = (points: readonly AxisPoint[]) =>
  JSON.stringify(points.map(({ key, label, description }) => [key, label, description ?? null]))

/**
 * Whether a chart's axis is what its group holds already, so a chart that tells its group the
 * same on every drawing changes nothing and draws nothing again.
 */
export function sameAxis(held: GroupedAxis | undefined, axis: GroupedAxis): boolean {
  if (held === undefined) return false
  const { unit, span, gutter, legend } = held
  const alike = unit === axis.unit && gutter === axis.gutter && legend === axis.legend
  const spanned = span.min === axis.span.min && span.max === axis.span.max
  return alike && spanned && namesOf(held.points) === namesOf(axis.points)
}

/**
 * What a group holds once a chart has told it its axis (`undefined` once the chart no longer
 * draws): the same map where nothing changed, so the group and its charts draw nothing again.
 */
export function heldAxes(
  held: ReadonlyMap<string, GroupedAxis>,
  id: string,
  axis: GroupedAxis | undefined,
): ReadonlyMap<string, GroupedAxis> {
  if (axis === undefined ? !held.has(id) : sameAxis(held.get(id), axis)) return held
  const next = new Map(held)
  if (axis === undefined) next.delete(id)
  else next.set(id, axis)
  return next
}

/**
 * What a group holds once a plot has told it the room it keeps under its lowest tick's line
 * (`undefined` once it no longer draws): the same map where nothing changed.
 */
export function heldRooms(
  held: ReadonlyMap<string, number>,
  id: string,
  room: number | undefined,
): ReadonlyMap<string, number> {
  if (held.get(id) === room) return held
  const next = new Map(held)
  if (room === undefined) next.delete(id)
  else next.set(id, room)
  return next
}

/**
 * The plot's height a chart draws at: its own, default 160, or, in a group, the group's, which its
 * own may repeat (none, `undefined` or a page's `null`, takes it). One that names another throws,
 * which fails its section alone, in a group of one chart as in a group of many, so a page that
 * draws one chart draws more: charts of one value axis at two heights would draw equal values at
 * two heights.
 */
export function heightIn(
  chart: string,
  height: number | null | undefined,
  group: number | undefined,
): number {
  if (group === undefined) return height ?? PLOT_HEIGHT
  if ((height ?? group) === group) return group
  throw new RangeError(
    `${chart} in a ChartGroup draws at the group's height, ${String(group)} px, never ${describeValue(height)}: one value axis needs one height. Set the ChartGroup's height.`,
  )
}
