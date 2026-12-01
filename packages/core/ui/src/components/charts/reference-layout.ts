import type { ChartMessages } from "../../locale/message-types.js"
import { CROSSHAIR_GAP, LABEL_PX, textWidth, type Stretch } from "./chart-layout.js"
import { choosePlaces } from "./reference-search.js"

/**
 * Where a chart's reference lines put their words: inside the plot, beside their own line or on
 * it where it keeps two dashes showing beside them, never across another line the plot draws
 * (another reference's, or the zero line, whether a reference at zero names it or not), clear of
 * each other's words and, where a place allows, of the marks and the grid, cut short where the
 * plot is too narrow for them, never past its edge.
 * Pure, so it is tested at 360, 720 and 1240 px without a browser; the widths are `textWidth`'s,
 * the widest any of the fonts a page sets them in takes, at the labels' size the page sets.
 */

/**
 * A reference's words in at most `room` px at `px`: the page's label and the value whole, else
 * the label cut short with an ellipsis (`Service le…: 1h 30m`), the value always whole; `null`
 * where not even a letter of the label fits beside it, so no word runs past the plot.
 */
export function fitWords(
  reference: { label: string; value: string },
  room: number,
  px: number,
  words: ChartMessages["reference"],
): string | null {
  const chars = Array.from(reference.label.trim())
  for (let n = chars.length; n > 0; n -= 1) {
    const cut = n === chars.length ? chars.join("") : `${chars.slice(0, n).join("").trimEnd()}…`
    const text = words({ label: cut, value: reference.value })
    if (textWidth(text, px) <= room) return text
  }
  return null
}

/**
 * A label's room above its baseline and below it at 13 px, in px: the box Chromium gives a 13 px
 * label, measured at 13 and 4 px in Geist, 13 and 3 in DejaVu Sans and Lato, 12 and 3 in
 * Liberation Sans, and a pixel more above for a system font set taller, so the box holds what a
 * browser paints. A larger size scales them.
 */
const ASCENT = 14
const DESCENT = 4
/** Between a reference's words and its line, and between the words of two references. */
const LABEL_GAP = 3
/** Between the value axis' gutter and the words at the plot's left. */
export const LABEL_INSET = 4
/** How far apart the places the words try along their line lie. */
const STRIDE = 8

/** A box on the plot, in px. */
export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** Where a reference's words sit: their anchor, which end of the text that is, their baseline. */
interface ReferenceLabel {
  text: string
  x: number
  anchor: "start" | "end"
  baseline: number
  box: Box
}

/**
 * A reference as a plot draws it: its row, whether it draws a line of its own (not on the zero
 * line, which keeps its row unbroken), and its words; `null` where no place holds them, and then
 * the plot draws none of it (the chart's table names it), never a line nobody can read.
 */
export interface PlacedReference {
  y: number
  dash: boolean
  label: ReferenceLabel | null
}

/**
 * Where the words may sit: from the plot's left to its right, from its top to its foot (words on
 * their line up to `roof`, the drawing's top, as the top tick's label rises), at the labels' size
 * `px`, never across the zero line (`zero`, its row, which words reach above the plot's foot),
 * clear of the value axis' hairlines (`grid`, their rows) and of the marks (`marks`: whether a
 * bar, a series' line or a dot comes into a box) where a place allows.
 */
export interface PlotBox {
  left: number
  right: number
  top: number
  roof: number
  foot: number
  grid: readonly number[]
  zero: number
  marks: (box: Box) => boolean
  px: number
}

/**
 * A reference to place: its line's row, its dash, and its words as they fit (`null`: none fit)
 * beside the line (`text`, the plot's width) and on it (`onText`, the plot's width less the
 * stretch of dash words on their line leave showing, `ON_LINE_ROOM`).
 */
export interface ReferenceLine {
  y: number
  text: string | null
  onText: string | null
  dash: boolean
}

/**
 * The shortest stretch of its dash a line shows beside its words on it, on one side at least: two
 * dashes of `REFERENCE_DASH` (4 3), so the words read as a line's, never as a caption.
 */
const DASH_STRETCH = 14

/** What words on their line leave of the plot's width: that stretch and the dash's break. */
const ON_LINE_ROOM = DASH_STRETCH + CROSSHAIR_GAP

/**
 * A reference as the layout takes it, from its page's label and its value as the chart writes it
 * on its row `y`: a dash of its own unless it lies on the zero line, its words fit to the plot's
 * width beside the line and to that width less `ON_LINE_ROOM` on it.
 */
export function referenceLine(
  reference: { label: string; value: string },
  y: number,
  plot: Pick<PlotBox, "left" | "right" | "zero" | "px">,
  words: ChartMessages["reference"],
): ReferenceLine {
  const room = plot.right - plot.left
  return {
    y,
    dash: y !== plot.zero,
    text: fitWords(reference, room, plot.px, words),
    onText: fitWords(reference, room - ON_LINE_ROOM, plot.px, words),
  }
}

/** Where words sit: beside their line (above or below it) or on it, at `x` by their `anchor`. */
interface Place {
  x: number
  anchor: "start" | "end"
  side: "above" | "below" | "on"
}

/**
 * Words at a place, the side of their line they sit on, their box with the gap around it, and the
 * other references whose lines they would run across, by their place in the layout's order.
 */
type Placed = ReferenceLabel & { side: Place["side"]; room: Box; across: readonly number[] }

/**
 * A row words keep clear of: a reference's, by its place in the layout's order, or the zero
 * line's (`at` -1).
 */
interface Row {
  at: number
  y: number
}

/**
 * The places along a line, from the plot's left to its right: the left first, where the latest
 * points and the crosshair a focused plot opens on are not.
 */
function along(width: number, plot: PlotBox): Omit<Place, "side">[] {
  const at: Omit<Place, "side">[] = []
  for (let x = plot.left; x + width < plot.right; x += STRIDE) at.push({ x, anchor: "start" })
  at.push({ x: plot.right, anchor: "end" })
  return at
}

/** The baseline of words on `side` of the row `y`, and their box's top and bottom from it. */
function rowsOf(side: Place["side"], y: number, scale: number) {
  const [ascent, descent] = [ASCENT * scale, DESCENT * scale]
  const baselines = {
    above: y - LABEL_GAP - descent,
    below: y + LABEL_GAP + ascent,
    on: y + (ascent - descent) / 2,
  }
  const baseline = baselines[side]
  return { baseline, top: baseline - ascent, bottom: baseline + descent }
}

/**
 * Between the words and a mark: less than the gap to their line, so a bar that only meets the
 * line (one below zero, under words above the zero line) leaves them room.
 */
const MARK_GAP = 2

/** `box` grown by `gap` on every side. */
const grown = (box: Box, gap = LABEL_GAP): Box => ({
  left: box.left - gap,
  right: box.right + gap,
  top: box.top - gap,
  bottom: box.bottom + gap,
})

/**
 * The `rows` (the other references', the zero line's) that words on `side` of the row `y` run
 * across, where they would read as that line's words: words beside their line keep the gap to it
 * from another line too, words on it, which their own line's break names, only their box. The
 * same all along the line.
 */
function acrossOf(side: Place["side"], y: number, scale: number, rows: readonly Row[]): number[] {
  const { top, bottom } = rowsOf(side, y, scale)
  const gap = side === "on" ? 0 : LABEL_GAP
  return rows.flatMap((row) => (row.y > top - gap && row.y < bottom + gap ? [row.at] : []))
}

/** The words `text`, `width` px wide, at `place` by the line on row `y`, across the lines `across`. */
function labelAt(
  { text, width }: { text: string; width: number },
  { y, across }: { y: number; across: readonly number[] },
  place: Place,
  plot: PlotBox,
): Placed {
  const left = place.anchor === "start" ? place.x : place.x - width
  const { baseline, top, bottom } = rowsOf(place.side, y, plot.px / LABEL_PX)
  const box = { left, right: left + width, top, bottom }
  const { x, anchor, side } = place
  return { text, x, anchor, baseline, box, side, room: grown(box), across }
}

/** Whether two boxes overlap. */
export const overlap = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** Whether a row (a hairline's y) runs through `box`. */
const crosses = (box: Box, rows: readonly number[]): boolean =>
  rows.some((row) => row > box.top && row < box.bottom)

/** Whether words stay inside the plot: words on their line may rise to its roof. */
const inside = ({ box, side }: Placed, plot: PlotBox): boolean =>
  box.top >= (side === "on" ? plot.roof : plot.top) &&
  box.bottom <= plot.foot &&
  box.left >= plot.left &&
  box.right <= plot.right

/**
 * How good a place is, the lower the better: beside the line clear of the marks and the grid
 * (0), across a grid hairline (1), on the line, which breaks under them and shows two dashes
 * beside them (2, 3), and the same four over the marks (4 to 7); `null` past the plot. `grid`
 * holds the hairlines but on the line's own row, which its ground covers.
 */
function rankOf(at: Placed, plot: PlotBox, grid: readonly number[]): number | null {
  if (!inside(at, plot)) return null
  const over = plot.marks(grown(at.box, MARK_GAP)) ? 4 : 0
  return over + (at.side === "on" ? 2 : 0) + (crosses(at.room, grid) ? 1 : 0)
}

/**
 * Whether words on their line leave it a stretch of its dash beside them, on one side at least:
 * the dash runs from the value axis' gutter (`LABEL_INSET` left of the plot's left) to its right,
 * broken 2 px either side of the words.
 */
const keepsDash = ({ box }: Placed, plot: PlotBox): boolean =>
  Math.max(
    box.left - CROSSHAIR_GAP - (plot.left - LABEL_INSET),
    plot.right - box.right - CROSSHAIR_GAP,
  ) >= DASH_STRETCH

/**
 * The words of `line` on `side` of it at each place along it, from the plot's left, each naming
 * the `rows` of the others it runs across: none where that side runs across the zero line's row
 * (`at` -1, which no reference left out frees), none on the zero line's row (which keeps it
 * unbroken), and on the line only where its dash keeps a stretch beside them.
 */
function sideOf(line: ReferenceLine, side: Place["side"], plot: PlotBox, rows: readonly Row[]) {
  const text = side === "on" ? line.dash && line.onText : line.text
  const across = acrossOf(side, line.y, plot.px / LABEL_PX, rows)
  if (!text || across.includes(-1)) return []
  const words = { text, width: textWidth(text, plot.px) }
  const row = { y: line.y, across }
  const at = along(words.width, plot).map((p) => labelAt(words, row, { ...p, side }, plot))
  return side === "on" ? at.filter((label) => keepsDash(label, plot)) : at
}

/** The sides of its line words try, above it before below it, then on it. */
const SIDES: readonly Place["side"][] = ["above", "below", "on"]

/**
 * The places the words of `line` may take ({@link sideOf}), best first by {@link rankOf}, and
 * along their line from the plot's left, above it before below it.
 */
function placesOf(line: ReferenceLine, plot: PlotBox, rows: readonly Row[]) {
  const grid = plot.grid.filter((row) => row !== line.y)
  return SIDES.flatMap((side) => sideOf(line, side, plot, rows))
    .flatMap((label) => {
      const rank = rankOf(label, plot, grid)
      return rank === null ? [] : [{ label, rank }]
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ label }) => label)
}

/** The words as a plot draws them, without what the layout chose them by. */
const labelOf = ({ text, x, anchor, baseline, box }: Placed): ReferenceLabel => ({
  text,
  x,
  anchor,
  baseline,
  box,
})

/**
 * The references by their rows, then their words, each with its place in the page's list: an
 * order of their own, never the page's.
 */
function byRow(lines: readonly ReferenceLine[]): { line: ReferenceLine; i: number }[] {
  const order = (a: string, b: string) => Number(a > b) - Number(a < b)
  return lines
    .map((line, i) => ({ line, i }))
    .sort((a, b) => a.line.y - b.line.y || order(String(a.line.text), String(b.line.text)))
}

/**
 * Each reference's words at a place that fits: inside the plot, beside their line or on it where
 * its dash keeps a stretch of two dashes beside them (the words cut to the room that leaves),
 * never across another line the plot draws (another reference's dash, or the zero line wherever
 * it lies above the plot's foot, whether a reference at zero names it, is left out or is absent),
 * clear of each other's words, and of the marks and the grid's hairlines where a place allows.
 * Beside a line the words keep the gap to every other reference's line and to the zero line
 * above the plot's foot, on it their box off them. The references go by their rows, never the
 * page's order, and `choosePlaces` gives each the best place left for it: wherever the words of
 * all of them find a place together, it finds one within its budget. Where they cannot (a crowd
 * on one row of a narrow plot, lines closer than the words are tall, a line by the zero line), it
 * names as many as it finds a place for, leaving the lower ones out first, and a reference left
 * out bars no place of the others (the zero line stays drawn, and bars its places still); one
 * whose words do not fit beside their value at all (a plot too narrow for a letter) is left out
 * too. The plot draws a reference left out neither line nor words; the chart's table still names
 * it.
 */
export function placeReferences(lines: readonly ReferenceLine[], plot: PlotBox): PlacedReference[] {
  const order = byRow(lines)
  const rows = order.flatMap(({ line }, at) => (line.text ? [{ at, y: line.y }] : []))
  if (plot.zero < plot.foot) rows.push({ at: -1, y: plot.zero })
  const places = order.map(({ line }, at) =>
    placesOf(
      line,
      plot,
      rows.filter((row) => row.at !== at),
    ),
  )
  const chosen = choosePlaces(places, {
    clash: (a, b) => overlap(a.room, b.box),
    barredBy: (place) => place.across,
  })
  const found = new Map(order.map(({ i }, k) => [i, chosen[k]]))
  return lines.map((line, i) => {
    const at = found.get(i)
    return { y: line.y, dash: line.dash, label: at ? labelOf(at) : null }
  })
}

/**
 * Where the crosshair at `x` leaves room to the words it would cross: their box and 2 px of the
 * surface either side, so it never runs through a reference's words.
 */
export function wordGaps(placed: readonly PlacedReference[], x: number): Stretch[] {
  return placed.flatMap(({ label }) => {
    if (!label || x <= label.box.left - CROSSHAIR_GAP || x >= label.box.right + CROSSHAIR_GAP) {
      return []
    }
    return [{ top: label.box.top - CROSSHAIR_GAP, bottom: label.box.bottom + CROSSHAIR_GAP }]
  })
}

/** The shortest stretch of a dash drawn beside words: one dash (`REFERENCE_DASH`). */
const STRETCH_MIN = 4

/**
 * The dash of `reference` from `left` to `right` on its row, broken under its own words where
 * they sit on it, 2 px of the surface either side, so no line runs through words; a stretch
 * shorter than a dash beside them is left out. No other reference's words lie across its row (the
 * layout keeps them off it), so nothing else breaks it.
 */
export function referencePath(
  { y, label }: PlacedReference,
  ends: { left: number; right: number },
): string {
  const on = label && label.box.top < y && y < label.box.bottom ? label.box : null
  const stretches = on
    ? [
        [ends.left, on.left - CROSSHAIR_GAP],
        [on.right + CROSSHAIR_GAP, ends.right],
      ]
    : [[ends.left, ends.right]]
  return stretches
    .flatMap(([from = 0, to = 0]) =>
      to - from >= STRETCH_MIN ? [`M${String(from)} ${String(y)} H${String(to)}`] : [],
    )
    .join(" ")
}
