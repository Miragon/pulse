import type { ChartPoint } from "../../format/chart-types.js"

/**
 * The one point axis of a `ChartGroup`: the points of the charts that join, joined by key in their
 * one order, so a day stands at one place in each of them, and each such chart laid on it, a point
 * it lacks drawn as unknown, as a missing value is. Whether points join is the data's, which every
 * read may change, so a chart whose points join no order with those of the charts before it draws
 * on its own points, as it would alone, and never fails for it. Pure, so the rules are tested
 * without a render.
 */

/** A point as a group's axis holds it: what names it, never its values. */
export type AxisPoint = Pick<ChartPoint, "key" | "label" | "description">

/** Where a chart's points find no one place on the axis: the first key that has none. */
interface Misplaced {
  misplaced: string
}

/** A key the chart holds twice, the first such: a point stands at one place. */
function twiceOf(points: readonly AxisPoint[]): string | undefined {
  const seen = new Set<string>()
  for (const { key } of points) {
    if (seen.has(key)) return key
    seen.add(key)
  }
  return undefined
}

/**
 * The axis with a chart's points joined into it: every key of both, in the order both keep,
 * the axis' names for its own keys. Between two keys both hold, only one side may hold keys of
 * its own (and so before the first and after the last), or no order joins them: which day comes
 * first is nowhere written. A key twice, keys in another order than the axis', or keys of its own
 * where the axis has its own find no one place, and the first such key is returned instead.
 */
export function joinAxis(
  axis: readonly AxisPoint[],
  points: readonly AxisPoint[],
): AxisPoint[] | Misplaced {
  const twice = twiceOf(points)
  if (twice !== undefined) return { misplaced: twice }
  const at = new Map(axis.map((point, i) => [point.key, i]))
  const joined: AxisPoint[] = []
  let next = 0
  let own: AxisPoint[] = []
  for (const point of points) {
    const i = at.get(point.key)
    if (i === undefined) {
      own.push(point)
      continue
    }
    const [first] = own
    if (i < next) return { misplaced: point.key }
    if (first && i > next) return { misplaced: first.key }
    joined.push(...own, ...axis.slice(next, i + 1))
    own = []
    next = i + 1
  }
  const [trailing] = own
  if (trailing && next < axis.length) return { misplaced: trailing.key }
  return [...joined, ...own, ...axis.slice(next)]
}

/**
 * The axis a chart lies on in its group, `undefined` where it lies on none: the points of the
 * group's charts (by id, in the order they came) joined one chart after the other, a chart whose
 * points find no one place among those before it adding nothing. The chart's own points stand in
 * its place as it draws them now, never as the group last held them, which may be a drawing old:
 * so a chart whose points changed order or keys since is never laid on its own old ones. Where its
 * points join, the axis once every chart is joined; where they do not, none, and it draws alone.
 */
export function axisFor(
  charts: ReadonlyMap<string, readonly AxisPoint[]>,
  id: string,
  points: readonly AxisPoint[],
): readonly AxisPoint[] | undefined {
  let axis: readonly AxisPoint[] = []
  let lies = false
  const order = charts.has(id) ? charts : new Map([...charts, [id, points]])
  for (const [chart, held] of order) {
    const joined = joinAxis(axis, chart === id ? points : held)
    if (!Array.isArray(joined)) continue
    axis = joined
    lies ||= chart === id
  }
  return lies ? axis : undefined
}

/**
 * A chart's points in its group (`charts`, each chart's points by its id; none outside one):
 * laid on the group's one point axis where they join it, a point the chart lacks as the axis names
 * it with no value (unknown, as a missing value is: its bar not drawn, its line broken, its table
 * row "unknown"), so the charts' days line up; its own points as they are where they join no
 * order with the earlier charts' ({@link axisFor}), outside a group or with no point to add. A
 * key twice is the page's own mistake, the one that throws: a RangeError naming it, which fails
 * the chart's section alone.
 */
export function pointsInGroup(
  chart: string,
  charts: ReadonlyMap<string, readonly AxisPoint[]> | undefined,
  id: string,
  points: readonly ChartPoint[],
): readonly ChartPoint[] {
  if (charts === undefined) return points
  const twice = twiceOf(points)
  if (twice !== undefined) {
    throw new RangeError(
      `${chart} in a ChartGroup takes each point's key once, never ${JSON.stringify(twice)} twice: a point stands at one place on the group's one point axis.`,
    )
  }
  const axis = axisFor(charts, id, points)
  if (axis === undefined || axis.length === points.length) return points
  const own = new Map(points.map((point) => [point.key, point]))
  return axis.map((point) => own.get(point.key) ?? { ...point, values: {} })
}
