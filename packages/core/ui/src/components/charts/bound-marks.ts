import type { Count } from "../../format/index.js"
import type { ChartPoint } from "../../format/chart-types.js"
import { barEnd, barSlot, type Slots, type Span } from "./chart-layout.js"
import type { SeriesSlot, SlottedSeries } from "./chart-series.js"
import { boundOf } from "./chart-values.js"
import type { CellBox } from "./heat-layout.js"
import type { Box } from "./reference-layout.js"

/**
 * Where a lower bound (`{ atLeast }`, a count a server stopped at) shows on the plot: an arrow up
 * from where its bound is drawn, the way a lower limit has long been plotted, so the value reads
 * "this or more" in its shape, while the tooltip writes `≥` and the table says "at least" as
 * before. It stands 2 px above a bar's end (inside a bar that hangs below zero where the bar holds
 * it, whose value may lie nearer zero, else under its end), above a line's point, above a stack's
 * whole, and in the middle of a heat grid's or a calendar's cell where the cell holds it. A mark
 * holds an arrow where the arrow with its ground and a pixel of the mark on every side fit inside
 * it ({@link arrowRoom}); a bar under 11 px wide, the arrow with its ground and half a pixel either
 * way, draws none ({@link BAR_ARROW_WIDTH}), as a cell too small for one. Pure, so the geometry is
 * tested without a render.
 */

/** An arrow's size in px: its head's half width and height, and its whole height. */
export interface ArrowSize {
  half: number
  head: number
  height: number
}

/** The arrow of a bar, a line or a roomy cell: 8 px wide and 8 px tall. */
export const PLOT_ARROW: ArrowSize = { half: 4, head: 4, height: 8 }

/** The arrow of a sparkline or a small cell: 6 px wide and 5 px tall. */
export const SMALL_ARROW: ArrowSize = { half: 3, head: 3, height: 5 }

/** Half the stem's width: 2 px on whole pixels where its middle is a whole pixel. */
const STEM = 1

/** The surface between a mark's end and the arrow's foot. */
export const BOUND_GAP = 2

/**
 * The ground of the surface around an arrow: its stroke, painted under its fill, with round joins
 * (`BoundMark`), so it lies 1 px around the arrow everywhere: a miter, the default, reached 2.4 px
 * past the head's corners and 1.4 px over its tip.
 */
const GROUND = 1

/**
 * The room a mark needs to hold an arrow of each size, in px: the arrow with its ground and a
 * pixel of the mark on every side, and half a pixel more either way, since the stem's middle and
 * the foot round to whole pixels. So the mark shows around the arrow wherever the mark lies, and an
 * arrow cut out of it reads as one: 13 by 13 for the plot's, 11 wide and 10 tall for the small one.
 */
export const arrowRoom = (size: ArrowSize) => ({
  width: 2 * (size.half + GROUND + 1) + 1,
  height: size.height + 2 * (GROUND + 1) + 1,
})

/**
 * A lower bound's arrow: its stem's middle and foot, its tip `size.height` above the foot, and
 * whether it lies on a filled mark (`onMark`): inside a bar of the first or a red series (the
 * incidents, the alarm), or in a heat cell of a strong band, whose mark under forced colours
 * covers its head. There it is
 * cut out of the mark in the surface (`BOUND_CUT_FILL`, the canvas under forced colours:
 * `BOUND_ON_MARK`), which stands off it where the foreground and GrayText do not.
 */
export interface BoundArrow {
  x: number
  foot: number
  size: ArrowSize
  onMark?: boolean
}

/**
 * Whether a value is a lower bound the plot can draw: `{ atLeast }` of a finite number. A value a
 * page without types passes as `{ atLeast: "12" }` draws nothing, as an unknown value does.
 */
export const isAtLeast = (value: Count | undefined): boolean =>
  typeof value === "object" && value !== null && boundOf(value) !== null

/**
 * The arrow over a mark that ends at `end` (a bar's end, a line's point), its middle at `x`: its
 * foot 2 px above the end, its stem on whole pixels.
 */
export function arrowAbove(x: number, end: number, size: ArrowSize = PLOT_ARROW): BoundArrow {
  return { x: Math.round(x), foot: Math.floor(end) - BOUND_GAP, size }
}

/** An arrow's outline: a stem 2 px wide under a head that points up, filled. */
export function arrowPath({ x, foot, size }: BoundArrow): string {
  const tip = foot - size.height
  const neck = tip + size.head
  return [
    `M${String(x - STEM)} ${String(foot)}`,
    `V${String(neck)}`,
    `H${String(x - size.half)}`,
    `L${String(x)} ${String(tip)}`,
    `L${String(x + size.half)} ${String(neck)}`,
    `H${String(x + STEM)}`,
    `V${String(foot)}`,
    "Z",
  ].join(" ")
}

/** Where an arrow lies with its ground, for a reference's words to keep clear of. */
export function arrowBox({ x, foot, size }: BoundArrow): Box {
  return {
    left: x - size.half - GROUND,
    right: x + size.half + GROUND,
    top: foot - size.height - GROUND,
    bottom: foot + GROUND,
  }
}

/**
 * The least width a bar takes an arrow at, in px: the arrow with its ground, 10 px, and half a
 * pixel more either way, since its stem's middle rounds to a whole pixel, so the arrow and its
 * ground lie inside the bar's columns wherever the bar lies: 11 px. A narrower bar (a month of days
 * on a phone) draws none, as a heat cell too small for one, so no arrow overhangs its bar into a
 * neighbour, above zero or below; the tooltip, the table and a screen reader still say "at least".
 */
export const BAR_ARROW_WIDTH = 2 * (PLOT_ARROW.half + GROUND) + 1

/** The slots whose bar forced colours fill (`BAR_FILL`): CanvasText, Highlight. */
const FILLED: readonly SeriesSlot[] = ["first", "danger"]

/** Where a bar lies across the plot: its left edge and its width. */
export interface BarSpan {
  x: number
  width: number
}

/**
 * The arrow of the bar `bar` of the lower bound `n` in `slot`, at its middle: 2 px over the
 * bar's end, over the zero line for 0. Below zero it stands inside the bar over its end, since the
 * value may lie nearer zero, where the bar holds it: as wide as {@link arrowRoom}, its ground under
 * the zero line's row, which bounds it above as the bar does on its sides. A bar 11 or 12 px wide,
 * or a shorter one, takes it 2 px under its end, pointing up at it, never cut out of a bar it would
 * run past and never across the zero line. A bar narrower than {@link BAR_ARROW_WIDTH} takes none
 * (`null`).
 */
export function barArrow(
  bar: BarSpan,
  n: number,
  y: (value: number) => number,
  slot: SeriesSlot,
): BoundArrow | null {
  if (bar.width < BAR_ARROW_WIDTH) return null
  const end = barEnd(n, y)
  const above = arrowAbove(bar.x + bar.width / 2, end)
  if (n >= 0) return above
  if (bar.width < arrowRoom(PLOT_ARROW).width || arrowBox(above).top <= Math.round(y(0))) {
    return { x: above.x, foot: Math.ceil(end) + BOUND_GAP + PLOT_ARROW.height, size: PLOT_ARROW }
  }
  return FILLED.includes(slot) ? { ...above, onMark: true } : above
}

/**
 * The room a bar chart keeps under its lowest tick's line `foot` for the arrows under the bars'
 * ends, as the room above the plot holds an arrow over a bar at the axis' top: how far the lowest
 * reaches past that line, in whole px, so none runs into the point labels under the plot. 0 where
 * none does, and so under a bar too narrow to take an arrow, which draws none.
 */
export function footRoom(arrows: readonly BoundArrow[], foot: number): number {
  return Math.max(0, ...arrows.map((arrow) => Math.ceil(arrowBox(arrow).bottom - foot)))
}

/**
 * The arrows over a bar chart's lower bounds, bar by bar as `BarChart` groups them, none over a
 * bar too narrow to take one.
 */
export function barBounds(
  points: readonly ChartPoint[],
  series: readonly SlottedSeries[],
  geometry: Slots,
  y: (value: number) => number,
): BoundArrow[] {
  const bar = barSlot(geometry.step, series.length)
  return points.flatMap((point, index) => {
    const start = geometry.left + index * geometry.step + bar.offset
    return series.flatMap((s, j) => {
      const value = point.values[s.key]
      const n = boundOf(value ?? null)
      if (n === null || !isAtLeast(value)) return []
      const arrow = barArrow(
        { x: start + j * (bar.width + bar.gap), width: bar.width },
        n,
        y,
        s.slot,
      )
      return arrow ? [arrow] : []
    })
  })
}

/** A point of a line, `null` where it has no value. */
type At = { x: number; y: number } | null

/** The arrows over a line's lower bounds, one per point with a value: `at` as the line draws it. */
export function lineBounds(
  series: SlottedSeries,
  points: readonly ChartPoint[],
  at: readonly At[],
  size: ArrowSize = PLOT_ARROW,
): BoundArrow[] {
  return points.flatMap((point, i) => {
    const p = at[i]
    return p && isAtLeast(point.values[series.key]) ? [arrowAbove(p.x, p.y, size)] : []
  })
}

/** A sparkline's arrow, its gap and its ground: the room it takes above its point. */
const SPARK_ROOM = BOUND_GAP + SMALL_ARROW.height + GROUND

/**
 * The room a sparkline keeps above its line, `inset` at the least (a dot's): more only where a
 * lower bound's arrow would leave the line's box, so the arrow over the highest bound ends inside
 * it and a box that clips (a KPI tile's) never cuts it. `foot` is the line's lowest y; a line too
 * short to hold an arrow above its foot (under 14 px tall) keeps its inset, and its arrows come
 * down over their points instead ({@link sparkArrow}).
 */
export function sparkTop(values: readonly Count[], span: Span, foot: number, inset: number) {
  const range = span.max > span.min ? span.max - span.min : 1
  let share = 0
  for (const value of values) {
    const n = boundOf(value)
    if (n !== null && isAtLeast(value)) share = Math.max(share, (n - span.min) / range)
  }
  if (share === 0 || foot <= SPARK_ROOM) return inset
  return Math.max(inset, foot - (foot - SPARK_ROOM) / share)
}

/**
 * A sparkline's small arrow over its point at `x`, `y`: 2 px above it, its ground ending inside
 * the box's top, so a box that clips never cuts it. Where the line is too short for
 * {@link sparkTop} to keep room above it, it comes down over its point.
 */
export function sparkArrow(x: number, y: number): BoundArrow {
  const arrow = arrowAbove(x, y, SMALL_ARROW)
  return { ...arrow, foot: Math.max(arrow.foot, SMALL_ARROW.height + GROUND) }
}

/** What a cell's edge, a hairline on `inner`'s outline, takes of its band: half a pixel a side. */
const EDGE = 1

/**
 * The arrow in the middle of a heat grid's or a calendar's cell `inner` (the rect its edge is
 * drawn on): the plot's where the band inside the edge holds it ({@link arrowRoom}), else the
 * small one, none in a cell too small for either (under 13 px wide: a year of days, or a year's
 * weeks in a phone's width), whose figure the tooltip and the table say.
 * `mark` is how tall the band's mark fills the cell from its foot under forced colours: the arrow
 * lies on it where it reaches the middle of the arrow's head.
 */
export function cellArrow(inner: CellBox, mark = 0): BoundArrow | null {
  const size = [PLOT_ARROW, SMALL_ARROW].find(
    (s) => inner.width - EDGE >= arrowRoom(s).width && inner.height - EDGE >= arrowRoom(s).height,
  )
  if (!size) return null
  const foot = Math.round(inner.y + (inner.height + size.height) / 2)
  const arrow = { x: Math.round(inner.x + inner.width / 2), foot, size }
  const head = foot - size.height + size.head / 2
  return mark > 0 && inner.y + inner.height - mark <= head ? { ...arrow, onMark: true } : arrow
}
