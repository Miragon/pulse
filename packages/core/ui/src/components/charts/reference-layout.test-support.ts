import type { ChartReference } from "../../format/chart-types.js"
import { en } from "../../locale/messages-en.js"
import { crisp, gutterWidth, plotTop, scaleY, slots, textWidth } from "./chart-layout.js"
import type { SlottedSeries } from "./chart-series.js"
import { niceTicks, spanOf } from "./chart-values.js"
import {
  LABEL_INSET,
  placeReferences,
  referenceLine,
  referencePath,
  type Box,
  type PlacedReference,
  type PlotBox,
} from "./reference-layout.js"
import { barBoxes, barMarks, lineMarks } from "./reference-marks.js"

/**
 * A plot and its references as a chart hands them to the layout, and what a layout must never do,
 * for the layout's tests (`reference-layout.test.ts`, `reference-rows.test.ts`).
 */

/**
 * A plot as a chart lays it out over `values` at the labels' size `px`: its top under the room
 * the labels take, its marks where `marks` says (none by default).
 */
export function plotOf(
  width: number,
  height: number,
  values: readonly number[],
  { px = 13, marks = () => false }: { px?: number; marks?: PlotBox["marks"] } = {},
) {
  const ticks = niceTicks(spanOf(values), "count", Math.max(2, Math.round(height / 48)))
  const top = plotTop(px)
  const y = scaleY({ min: Math.min(...ticks), max: Math.max(...ticks) }, top + height, height)
  const left = gutterWidth(ticks.map((tick) => tick.toLocaleString("en-US"))) + LABEL_INSET
  const grid = ticks.map((tick) => crisp(y(tick)))
  const zero = crisp(y(0))
  const plot: PlotBox = {
    left,
    right: width,
    top,
    roof: 0,
    foot: top + height,
    grid,
    zero,
    px,
    marks,
  }
  return { ...plot, y }
}

export const words = en.chart.reference
const LABELS = ["Warning", "Target", "Limit", "Plan", "Max"]
const ONE: SlottedSeries[] = [{ key: "v", label: "Orders", slot: "first" }]

/** The references' lines and words as a plot hands them to the layout. */
export function linesOf(
  references: readonly ChartReference[],
  plot: PlotBox & { y: (value: number) => number },
) {
  return references.map(({ value, label }) =>
    referenceLine({ label, value: String(value) }, crisp(plot.y(value)), plot, words),
  )
}

/** The references laid out as a plot hands them to the layout. */
export const place = (
  references: readonly ChartReference[],
  plot: PlotBox & { y: (value: number) => number },
) => placeReferences(linesOf(references, plot), plot)

/** References at `values`, each named by its place among them. */
export const named = (values: readonly number[]) =>
  values.map((value, i) => ({ value, label: LABELS[i % LABELS.length] }))

/** A seeded draw from 0 to 1, the same on every run. */
export function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

/**
 * A bar or a line chart's plot over `values` and its references as the chart lays it out at
 * `width` px, `height` px high and the labels at `px`: the axis spans both, zero among its ticks,
 * and the marks are the chart's bars or its line.
 */
export function chartOf(
  kind: "bar" | "line",
  values: readonly number[],
  references: readonly ChartReference[],
  { width = 720, height = 160, px = 13 }: { width?: number; height?: number; px?: number },
) {
  const span = spanOf([...values, ...references.map(({ value }) => value)])
  const ticks = niceTicks(span, "count", Math.min(5, Math.max(2, Math.round(height / 48))))
  const top = plotTop(px)
  const y = scaleY({ min: Math.min(...ticks), max: Math.max(...ticks) }, top + height, height)
  const geometry = slots(values.length, gutterWidth(ticks.map((tick) => String(tick))), width)
  const points = values.map((v, i) => ({ key: `d${String(i)}`, label: String(i), values: { v } }))
  const marks =
    kind === "bar"
      ? barMarks(barBoxes(points, ONE, geometry, y))
      : lineMarks([values.map((v, i) => ({ x: geometry.center(i), y: y(v) }))])
  const grid = ticks.map((tick) => crisp(y(tick)))
  const left = geometry.left + LABEL_INSET
  const foot = top + height
  return { left, right: width, top, roof: 0, foot, grid, zero: crisp(y(0)), marks, px, y }
}

const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** Every way a placed label breaks the layout's promises, in words: none for a good layout. */
export function broken(placed: readonly PlacedReference[], plot: PlotBox): string[] {
  const boxes = placed.flatMap(({ label }) => (label ? [label.box] : []))
  return placed.flatMap(({ label, y }, i) => {
    if (!label) return [`reference ${String(i)} has no words`]
    const { box, text } = label
    const on = box.top < y && y < box.bottom
    return [
      ...(box.left < plot.left || box.right > plot.right
        ? [`${text} leaves the plot's sides`]
        : []),
      ...(box.top < (on ? plot.roof : plot.top) || box.bottom > plot.foot
        ? [`${text} leaves the plot's height`]
        : []),
      ...(textWidth(text, plot.px) > box.right - box.left ? [`${text} is wider than its box`] : []),
      ...(on || box.bottom < y || box.top > y ? [] : [`${text} leaves its line`]),
      ...boxes.filter((other, j) => j !== i && overlap(box, other)).map(() => `${text} overlaps`),
    ]
  })
}

/** The rows of the lines the plot draws but `placed[i]`'s: the zero line, every other dash. */
const drawnBut = (placed: readonly PlacedReference[], i: number, zero: number) => [
  zero,
  ...placed.flatMap((other, j) => (j !== i && other.label && other.dash ? [other.y] : [])),
]

/** The rows of `rows` that run through `box`. */
const rowsIn = (box: Box, rows: readonly number[]) =>
  rows.filter((y) => box.top < y && y < box.bottom)

/**
 * The lines the plot draws that each label runs across other than its own, for each label: the
 * other references' dashes (a reference draws one only with its words) and the zero line, whether
 * a reference at zero names it, is left out or is absent, as the row `zero`.
 */
export const across = (placed: readonly PlacedReference[], zero: number) =>
  placed.map(({ label }, i) => (label ? rowsIn(label.box, drawnBut(placed, i, zero)) : []))

/** Between a reference's words and its line, where they stand beside it. */
const GAP = 3

/**
 * Every way placed words break the one rule of the plot's lines, in words, none for a good
 * layout: words across a line the plot draws other than their own ({@link across}), two words
 * over each other, a line drawn without its words by it (beside it, `GAP` px off, or on it).
 */
export function crossings(placed: readonly PlacedReference[], zero: number): string[] {
  return placed.flatMap(({ label, y }, i) => {
    if (!label) return []
    const { box, text } = label
    const by = [box.bottom - (y - GAP), box.top - (y + GAP)].some((d) => Math.abs(d) < 1e-9)
    return [
      ...rowsIn(box, drawnBut(placed, i, zero)).map((row) =>
        row === zero
          ? `"${text}" across the zero line`
          : `"${text}" across the line at ${String(row)}`,
      ),
      ...placed.flatMap((other, j) =>
        j > i && other.label && overlap(box, other.label.box)
          ? [`"${text}" over "${other.label.text}"`]
          : [],
      ),
      ...((box.top < y && y < box.bottom) || by ? [] : [`"${text}" away from its line`]),
    ]
  })
}

/** The shortest stretch of its dash a drawn line shows beside its words: two dashes of `4 3`. */
const STRETCH = 14

/**
 * Every drawn line (a reference with words, not at zero) whose dash shows no stretch of two dashes
 * beside its words, or whose path is drawn empty, in words: none for a good layout. The dash runs
 * from the value axis' gutter to the plot's right, as a chart draws it.
 */
export function dashless(placed: readonly PlacedReference[], plot: PlotBox): string[] {
  return placed.flatMap((reference) => {
    if (!reference.label || !reference.dash) return []
    const path = referencePath(reference, { left: plot.left - LABEL_INSET, right: plot.right })
    const runs = [...path.matchAll(/M([\d.]+) [\d.]+ H([\d.]+)/g)].map(
      ([, from = "0", to = "0"]) => Number(to) - Number(from),
    )
    const name = `"${reference.label.text}"`
    if (path === "") return [`${name} draws its line empty`]
    return runs.some((run) => run >= STRETCH) ? [] : [`${name} shows no two dashes of its line`]
  })
}
