import { chartValueOf, type Count } from "../../format/index.js"
import type { ChartPoint, ChartUnit } from "../../format/chart-types.js"
import { arrowAbove, BAR_ARROW_WIDTH, barArrow, isAtLeast, type BoundArrow } from "./bound-marks.js"
import { barEnd, barFromZero, barPath, barSlot, type Slots } from "./chart-layout.js"
import type { SeriesSlot, SlottedSeries } from "./chart-series.js"
import { boundOf } from "./chart-values.js"
import { describeValue } from "./reference-check.js"
import type { Box } from "./reference-layout.js"

/**
 * A `BarChart`'s stack (`ChartStack`): its series on the ramp drawn as the parts of one whole the
 * page declares, one bar a point, the whole's figure after the parts' in the tooltip and the table,
 * a red series (open incidents, the page's alarm) a bar of its own beside the stack. Pure, so the
 * refusals, the whole's honesty and the drawing's geometry are tested without a render.
 */

/** A stack as a chart draws it. */
export interface Stack {
  /** The whole's name, as the page declared it. */
  label: string
  /** The parts, the series on the ramp in their order: the first stands on the zero line. */
  parts: readonly SlottedSeries[]
  /**
   * The red series (open incidents, the page's alarm), each a bar of its own beside the stack,
   * never a part.
   */
  beside: readonly SlottedSeries[]
  /** The whole's key among a point's figures, one no series takes. */
  key: string
}

/**
 * The stack a chart draws, none without one (`undefined`, or a page's `null`). A page without
 * types can pass anything, so each refusal throws a RangeError that names what it got, which fails
 * the page's section alone: a stack without its whole's name (its words say what the bars add up
 * to), a stack of another unit than counts (only counts of disjoint parts add up to their whole; a
 * duration, a share or a number of the page's own, an average or a rate, need not), and a stack
 * without a series on the ramp.
 */
export function stackOf(
  chart: string,
  stack: unknown,
  unit: ChartUnit,
  series: readonly SlottedSeries[],
): Stack | null {
  if (stack === undefined || stack === null) return null
  const label = (stack as { label?: unknown }).label
  if (typeof label !== "string" || label.trim() === "") {
    throw new RangeError(
      `${chart}'s stack is { label }, the name of the whole its parts make up, never ${describeValue(stack)}.`,
    )
  }
  if (unit !== "count") {
    throw new RangeError(
      `${chart} stacks counts only, never the unit ${describeValue(unit)}: only counts of disjoint parts add up to their whole. Draw the series unstacked.`,
    )
  }
  const parts = series.filter((s) => s.slot !== "danger")
  if (parts.length === 0) {
    throw new RangeError(
      `${chart} stacks its series on the ramp, and it has none: a red series, open incidents or the page's alarm, is never a part.`,
    )
  }
  const keys = new Set(series.map((s) => s.key))
  let key = "whole"
  while (keys.has(key)) key = `${key}_`
  return { label, parts, beside: series.filter((s) => s.slot === "danger"), key }
}

/** A part's value at a point, as the chart reads it. */
const partOf = (point: ChartPoint, part: SlottedSeries): Count =>
  chartValueOf(point.values[part.key] ?? null)

/**
 * A part's value at a point, refused below zero: a part, or a lower bound of one, below zero is no
 * part of a whole, and a stack could only hide it or draw a bar that is not the whole, so it
 * throws, naming its series and its point.
 */
function partAt(chart: string, point: ChartPoint, part: SlottedSeries): Count {
  const value = partOf(point, part)
  if ((boundOf(value) ?? 0) >= 0) return value
  throw new RangeError(
    `${chart} stacks counts of zero or more, never ${describeValue(value)} (the series "${part.key}" at the point "${point.key}"): a part below zero is no part of a whole. Draw the series unstacked.`,
  )
}

/**
 * The whole of a point's parts: their sum while every part is exact, a lower bound of it while a
 * part is one (`{ atLeast }`, the sum of the bounds), and unknown (`null`) while a part is, never
 * a sum that leaves an unknown part out (`MeterRows`' rule). A part below zero throws.
 */
export function wholeOf(chart: string, stack: Stack, point: ChartPoint): Count {
  const values = stack.parts.map((part) => partAt(chart, point, part))
  let sum = 0
  for (const n of values.map(boundOf)) {
    if (n === null) return null
    sum += n
  }
  if (!Number.isFinite(sum)) return null
  return values.every((value) => typeof value === "number") ? sum : { atLeast: sum }
}

/** A column of a chart's tooltip and table: a series in its slot, or a stack's whole, in none. */
export interface FigureColumn {
  key: string
  label: string
  slot: SeriesSlot | null
}

/**
 * What a chart says of each point, and what its axis spans. Without a stack: each series' value,
 * the axis over them all. With one: the parts, the whole after them and the incident series, each
 * point holding its whole under the stack's key, the axis over the wholes and the incident series
 * (a part never reaches past its whole).
 */
export interface Figures {
  columns: readonly FigureColumn[]
  points: readonly ChartPoint[]
  /** The keys of the values the axis spans: the ends of what the plot draws. */
  spanned: readonly string[]
  stack: Stack | null
}

export function figuresOf(
  chart: string,
  series: readonly SlottedSeries[],
  points: readonly ChartPoint[],
  stack: Stack | null,
): Figures {
  if (!stack) return { columns: series, points, spanned: series.map((s) => s.key), stack }
  return {
    columns: [...stack.parts, { key: stack.key, label: stack.label, slot: null }, ...stack.beside],
    points: points.map((point) => ({
      ...point,
      values: { ...point.values, [stack.key]: wholeOf(chart, stack, point) },
    })),
    spanned: [stack.key, ...stack.beside.map((s) => s.key)],
    stack,
  }
}

/** The surface a stack keeps between two parts, in px, in every mode. */
export const STACK_GAP = 2

/**
 * How far above the gap under it a part's outline starts: half the 1 px edge forced colours draw
 * the hollow second series with, so the edge lies inside the part's box and the gap keeps its two
 * rows of the surface there too.
 */
const EDGE_INSET = 0.5

/** The least a part reaches past what it stands on, as a bar past the zero line. */
const PART_MIN = 1

/** A part a stack draws: its series, its slot's colour and its outline. */
export interface StackPart {
  key: string
  slot: SeriesSlot
  d: string
  /** Its top on the plot: the stack's top for the last part drawn. */
  top: number
}

/** The outline of a part between two others: square at both ends. */
const squarePath = (x: number, width: number, top: number, base: number): string =>
  `M${String(x)} ${String(base)} V${String(top)} H${String(x + width)} V${String(base)} Z`

/** A part's key and slot. */
const slotOf = ({ key, slot }: SlottedSeries) => ({ key, slot })

/** The parts a point's stack draws with their values, none while a part is unknown. */
function drawnParts(stack: Stack, point: ChartPoint): { part: SlottedSeries; n: number }[] {
  const drawn: { part: SlottedSeries; n: number }[] = []
  for (const part of stack.parts) {
    const n = boundOf(partOf(point, part))
    if (n === null) return []
    if (n > 0) drawn.push({ part, n })
  }
  return drawn
}

/**
 * The parts of a point's stack on the scale `y`, in a bar `width` wide from `x`. The stack is the
 * bar of its whole: its top at the whole's y, a pixel past the zero line at least, as a bar's, so
 * equal wholes share one top and no part reaches past the whole nor the axis' end; a reference
 * line at the whole, drawn on a whole pixel row, meets the top within half a pixel of that row.
 * Inside it the first part stands on the zero line's upper edge, its top on the whole pixel
 * nearest its value, and the second on it with 2 px of the surface between them
 * ({@link STACK_GAP}), its outline half a pixel above the gap ({@link EDGE_INSET}). The gap lies
 * under the second part; where that leaves the second part less than a pixel, the first part gives
 * up the room, never the whole. The stack's end is rounded as a bar's, the end between the parts
 * square on a whole pixel, so the gap is two whole rows. A whole too short to hold each part a
 * pixel and the gap between them (4.5 px) draws as one bar of the whole in its larger part's slot:
 * its parts cannot be told apart at that height, and the tooltip and the table name them. A part
 * of 0 draws nothing and leaves no gap. A stack whose whole is unknown draws nothing at all: its
 * known parts alone would read as the whole and the unknown one as none. A lower bound draws to
 * its bound, so the stack reaches its whole's bound. A stack has two parts at most, the ramp's two
 * series (`slotSeries`).
 */
export function stackParts(
  stack: Stack,
  point: ChartPoint,
  bar: { x: number; width: number },
  y: (value: number) => number,
): StackPart[] {
  const [lower, upper] = drawnParts(stack, point)
  if (!lower) return []
  const edge = Math.round(y(0))
  const top = Math.min(y(lower.n + (upper?.n ?? 0)), edge - PART_MIN)
  const highest = Math.ceil(top + PART_MIN + STACK_GAP + EDGE_INSET)
  if (!upper || highest > edge - PART_MIN) {
    const { part } = upper && upper.n > lower.n ? upper : lower
    return [{ ...slotOf(part), d: barPath(bar.x, bar.width, top, edge), top }]
  }
  const between = Math.min(edge - PART_MIN, Math.max(highest, Math.round(y(lower.n))))
  const base = between - STACK_GAP - EDGE_INSET
  return [
    { ...slotOf(lower.part), d: squarePath(bar.x, bar.width, between, edge), top: between },
    { ...slotOf(upper.part), d: barPath(bar.x, bar.width, top, base), top },
  ]
}

/** A red bar beside a stack (incidents, the alarm): its series' slot and its outline from zero. */
interface BesideBar {
  key: string
  slot: SeriesSlot
  d: string
}

/**
 * What one point of a stacked chart draws: its stack's parts, the bars beside it, their boxes, and
 * the arrows of its lower bounds.
 */
export interface StackGroup {
  parts: StackPart[]
  beside: BesideBar[]
  /** Where the stack and the bars beside it lie, for a reference's words to keep clear of. */
  boxes: Box[]
  /**
   * An arrow up from the stack's top where its whole is a lower bound (from the zero line where
   * every part is 0), and from each bar beside it that is one, each where its bar takes one
   * (`BAR_ARROW_WIDTH`).
   */
  bounds: BoundArrow[]
}

/**
 * Whether a point's whole is a lower bound: every part known, one of them a lower bound
 * (`wholeOf`'s `{ atLeast }`), so the stack's top is its bound.
 */
function wholeIsBound(stack: Stack, point: ChartPoint): boolean {
  const values = stack.parts.map((part) => partOf(point, part))
  return values.every((value) => boundOf(value) !== null) && values.some(isAtLeast)
}

/**
 * Each point's group in its slot of `geometry`: the stack first, then each red series' bar beside
 * it in their order (incidents, or the page's one alarm), 2 px of the surface between them as
 * between grouped bars; a red bar from the zero line, either way, as an unstacked bar. Every bar of
 * the chart is one whole number of pixels wide, the width of `barSlot`'s bar rounded down, a pixel
 * at least: never wider than that bar, and where the bars fill their slot the widest one width that
 * never overlaps a neighbour. Each group, centred in its slot, starts on a whole pixel, so every
 * group has the same shape at every point. With up to two incident series beside a stack, while a
 * point has a pixel a bar, no bar shares a column with another, and where a point has 6 px (a month
 * of days on a phone) a fifth of its slot stays air, so a stack keeps its gap in every mode, a
 * neighbour's hollow edge under forced colours, half a pixel past its box, falling on the air; a
 * third incident series keeps `barSlot`'s pixel between bars and can reach the next point's column
 * from 6 to 9 px a point, as unstacked bars can. In a narrower slot the bars of neighbouring points
 * touch, as unstacked bars do, and that edge can grey the gap's outer column. Under forced colours
 * a stack 2 px wide or narrower loses its second part's hollow, which its edge fills. Below a pixel
 * a bar (a year of days on a phone) the bars cover each other and the gap: the chart draws every
 * point it is given. A whole that is a lower bound takes an arrow up from the stack's top,
 * whichever part is one (the tooltip and the table say which), and so does an incident or alarm bar
 * that is one, each where its bar is 11 px wide or more ({@link BAR_ARROW_WIDTH}), none on a
 * narrower one, by the bars' one rule (`barArrow`), so an alarm's arrow stands where an incident's
 * would.
 */
export function stackGroups(
  stack: Stack,
  points: readonly ChartPoint[],
  geometry: Slots,
  y: (value: number) => number,
): StackGroup[] {
  const count = 1 + stack.beside.length
  const bar = barSlot(geometry.step, count)
  const width = Math.max(1, Math.floor(bar.width))
  const offset = (geometry.step - width * count - bar.gap * (count - 1)) / 2
  const zero = y(0)
  return points.map((point, index) => {
    const left = Math.round(geometry.left + index * geometry.step + offset)
    const parts = stackParts(stack, point, { x: left, width }, y)
    const top = parts.at(-1)?.top
    const boxes: Box[] = top === undefined ? [] : [{ left, right: left + width, top, bottom: zero }]
    const whole = wholeIsBound(stack, point) && width >= BAR_ARROW_WIDTH
    const bounds = whole ? [arrowAbove(left + width / 2, top ?? barEnd(0, y))] : []
    const beside = stack.beside.flatMap((s, j) => {
      const value = point.values[s.key] ?? null
      const n = boundOf(chartValueOf(value))
      const from = left + (j + 1) * (width + bar.gap)
      const arrow =
        n !== null && isAtLeast(value) ? barArrow({ x: from, width }, n, y, s.slot) : null
      if (arrow) bounds.push(arrow)
      if (n === null || n === 0) return []
      boxes.push({
        left: from,
        right: from + width,
        top: Math.min(y(n), zero),
        bottom: Math.max(y(n), zero),
      })
      return [{ key: s.key, slot: s.slot, d: barFromZero(from, width, n, y) }]
    })
    return { parts, beside, boxes, bounds }
  })
}
