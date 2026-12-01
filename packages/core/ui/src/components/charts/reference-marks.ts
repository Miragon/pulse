import type { ChartPoint } from "../../format/chart-types.js"
import { barSlot, type Slots } from "./chart-layout.js"
import type { SlottedSeries } from "./chart-series.js"
import { boundOf } from "./chart-values.js"
import { overlap, type Box } from "./reference-layout.js"

/**
 * Where a plot's marks lie, for the words of its reference lines to keep clear of where a place
 * allows (`PlotBox.marks`): a bar chart's bars, a line chart's lines and the dots of a value
 * alone. Pure, so it is tested without a render.
 */

/** Each bar's box, from the zero line to its value, as `BarChart` draws it. */
export function barBoxes(
  points: readonly ChartPoint[],
  series: readonly SlottedSeries[],
  geometry: Slots,
  y: (value: number) => number,
): Box[] {
  const bar = barSlot(geometry.step, series.length)
  const zero = y(0)
  return points.flatMap((point, index) => {
    const start = geometry.left + index * geometry.step + bar.offset
    return series.flatMap((s, j) => {
      const n = boundOf(point.values[s.key] ?? null)
      if (n === null || n === 0) return []
      const left = start + j * (bar.width + bar.gap)
      const top = Math.min(y(n), zero)
      return [{ left, right: left + bar.width, top, bottom: Math.max(y(n), zero) }]
    })
  })
}

/** A mark's stretch along the plot, and whether it comes into a box there. */
interface Mark {
  left: number
  right: number
  meets: (box: Box) => boolean
}

/** The width of a stretch of the plot a mark is filed under. */
const BUCKET = 16

/**
 * Whether one of `marks` comes into a box: each mark filed under the stretches of 16 px its own
 * stretch along the plot covers, so only the marks under the box's stretches are asked, and a
 * layout trying hundreds of places on a plot of a year's days asks a few marks for each.
 */
function marksIn(marks: readonly Mark[]): (box: Box) => boolean {
  const filed = new Map<number, Mark[]>()
  for (const mark of marks) {
    for (let k = Math.floor(mark.left / BUCKET); k <= Math.floor(mark.right / BUCKET); k += 1) {
      const under = filed.get(k)
      if (under) under.push(mark)
      else filed.set(k, [mark])
    }
  }
  return (box) => {
    for (let k = Math.floor(box.left / BUCKET); k <= Math.floor(box.right / BUCKET); k += 1) {
      if (filed.get(k)?.some((mark) => mark.meets(box))) return true
    }
    return false
  }
}

/** Whether a bar of `boxes` comes into a box. */
export const barMarks = (boxes: readonly Box[]): ((box: Box) => boolean) =>
  marksIn(
    boxes.map((bar) => ({ left: bar.left, right: bar.right, meets: (box) => overlap(bar, box) })),
  )

/** A point of a line, `null` where it has no value (the line breaks there). */
type At = { x: number; y: number } | null

/** A dot's radius: a value alone between two gaps, which a line cannot draw. */
const DOT = 4

/** Whether the line from `p` to `q` (`q` right of `p`) comes into `box`. */
function segmentIn(p: { x: number; y: number }, q: { x: number; y: number }, box: Box): boolean {
  const left = Math.max(p.x, box.left)
  const right = Math.min(q.x, box.right)
  if (left > right) return false
  const yAt = (x: number) => p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x)
  const [a, b] = [yAt(left), yAt(right)]
  return Math.max(a, b) >= box.top && Math.min(a, b) <= box.bottom
}

/** The marks of one line: a stretch between two values, the dot of a value alone. */
function lineMarksOf(at: readonly At[]): Mark[] {
  return at.flatMap((p, i) => {
    const next = at[i + 1]
    if (!p) return []
    if (next) return [{ left: p.x, right: next.x, meets: (box: Box) => segmentIn(p, next, box) }]
    if (at[i - 1]) return []
    const dot = { left: p.x - DOT, right: p.x + DOT, top: p.y - DOT, bottom: p.y + DOT }
    return [{ left: dot.left, right: dot.right, meets: (box: Box) => overlap(dot, box) }]
  })
}

/**
 * Whether one of `lines` (each its points in their order, as `LineChart` draws them) comes into
 * a box: a stretch between two values, or the dot of a value alone.
 */
export const lineMarks = (lines: readonly (readonly At[])[]): ((box: Box) => boolean) =>
  marksIn(lines.flatMap(lineMarksOf))
