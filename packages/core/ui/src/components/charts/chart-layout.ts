/**
 * The geometry of a chart in CSS pixels at the width its container measured: where the plot
 * starts after the axis' labels, where each point sits, how wide a bar is and which labels the
 * axis keeps so none collides with another. Pure, so it is tested at 360, 720 and 1240 px without
 * a browser.
 */

/** The axis labels' size: the type scale's small step, 13 px at the browser's 16 px root. */
export const LABEL_PX = 13
/** The small step in rem (`--text-small`), so a reader's font-size setting scales the labels. */
const LABEL_REM = 0.8125

/**
 * The labels' size in px under the root's font size `rootPx` (a reader's setting, 20 px for
 * Chrome's "Large"), 13 px where the root's is not a size.
 */
export function labelPxOf(rootPx: number): number {
  return Number.isFinite(rootPx) && rootPx > 0 ? rootPx * LABEL_REM : LABEL_PX
}

/**
 * Room above the plot at the labels' 13 px: for the top tick's label, which sits centred on its
 * grid line, and a reference's words on a line at the axis' top, which rise as far.
 */
export const PLOT_TOP = 10

/**
 * The room above the plot at the labels' size `px`: {@link PLOT_TOP} grown with them (13 px at
 * a 20 px root), so the words on a line at the axis' top still fit inside the drawing under a
 * reader's larger font setting.
 */
export function plotTop(px: number): number {
  return Math.ceil((PLOT_TOP * px) / LABEL_PX)
}
/**
 * A character's widest advance in em, by its kind, among Geist and the sans-serif fonts a page
 * sets its labels in where Geist is not loaded (a Claude artifact: the system's, such as DejaVu
 * Sans, Liberation Sans or Lato), each measured in Chromium with tabular figures and rounded up:
 * the narrow (the spaces the formatters write, a space and a no-break and a narrow no-break one;
 * punctuation; `f i j l r t I`), the digits and small letters, the capitals (and `€`). Every
 * other character (`m`, `w`, `M`, `W`, `%`, `+`, a minus sign, an ideographic or an em space, a
 * letter of another script) counts as the widest, so a label never runs over.
 */
const CHAR_EM: readonly (readonly [kind: RegExp, em: number])[] = [
  [/[ \u00a0\u202f.,:;'’!|()[\]/fijlrtI-]/u, 0.44],
  [/[\d$£¥°²³a-ln-vx-zß-åç-öø-ÿ]/u, 0.65],
  [/[A-LN-VX-ZÀ-ÅÇ-ÖØ-Þ€µ]/u, 0.82],
]
/** The widest: `W` in Lato, `m` and `%` in DejaVu Sans, a letter of another script. */
const WIDE_EM = 1.04
/** The space a label keeps to the next one on the axis; a calendar's month labels keep it too. */
export const LABEL_GAP = 12
/** Between the axis' labels and the plot. */
const GUTTER_GAP = 8

/** A character's em: by the first kind that holds it, else the widest. */
const emOf = (char: string): number => CHAR_EM.find(([kind]) => kind.test(char))?.[1] ?? WIDE_EM

/**
 * The widest `text` sets at `px` (the labels' size, 13 px by default) in any of those fonts,
 * never less: each character by its kind, so a label of digits keeps a tight gutter and one of
 * `%` or `m` gets its room.
 */
export function textWidth(text: string, px = LABEL_PX): number {
  return Math.ceil([...text].reduce((em, char) => em + emOf(char), 0) * px)
}

/** The width the value axis takes on the left: its widest label and the gap to the plot. */
export function gutterWidth(labels: readonly string[]): number {
  return Math.max(0, ...labels.map((label) => textWidth(label))) + GUTTER_GAP
}

/** The plot's horizontal layout: `count` even slots from `left` to `right`. */
export interface Slots {
  left: number
  /** One slot's width. */
  step: number
  /** The centre of slot `index`. */
  center: (index: number) => number
  /** The slot under the horizontal position `x`, clamped to the slots. */
  indexAt: (x: number) => number
}

export function slots(count: number, left: number, right: number): Slots {
  const n = Math.max(1, count)
  const step = Math.max(0, right - left) / n
  return {
    left,
    step,
    center: (index) => left + (index + 0.5) * step,
    indexAt: (x) => Math.min(n - 1, Math.max(0, Math.floor((x - left) / (step || 1)))),
  }
}

/** A label the axis keeps: its slot, its anchor point and which of its ends sits there. */
export interface PlacedLabel {
  index: number
  x: number
  anchor: "start" | "middle" | "end"
}

function placed(index: number, center: number, width: number, left: number, right: number) {
  if (center - width / 2 < left) return { index, x: left, anchor: "start" as const }
  if (center + width / 2 > right) return { index, x: right, anchor: "end" as const }
  return { index, x: center, anchor: "middle" as const }
}

function boxOf(label: PlacedLabel, width: number): [number, number] {
  if (label.anchor === "start") return [label.x, label.x + width]
  if (label.anchor === "end") return [label.x - width, label.x]
  return [label.x - width / 2, label.x + width / 2]
}

interface Axis {
  labels: readonly string[]
  center: (index: number) => number
  left: number
  right: number
}

/** Every `every`-th label from the last one backwards, and whether one had to be left out. */
function everyNth(axis: Axis, every: number): { kept: PlacedLabel[]; dropped: boolean } {
  const kept: PlacedLabel[] = []
  let dropped = false
  let edge = Number.POSITIVE_INFINITY
  for (let index = axis.labels.length - 1; index >= 0; index -= every) {
    const width = textWidth(axis.labels[index] ?? "")
    if (width === 0) continue
    const label = placed(index, axis.center(index), width, axis.left, axis.right)
    const [start, end] = boxOf(label, width)
    if (end + LABEL_GAP > edge) {
      dropped = true
      continue
    }
    kept.push(label)
    edge = start
  }
  return { kept: kept.reverse(), dropped }
}

/**
 * The labels an axis keeps between `left` and `right`: every n-th from the last one backwards
 * (the latest point is always named), n so the widest label and its gap fit between two
 * neighbours and an end label held inside the axis touches none, so the kept labels stay evenly
 * apart. Where even the latest alone is all that fits, it alone.
 */
export function placeLabels(
  labels: readonly string[],
  center: (index: number) => number,
  step: number,
  left: number,
  right: number,
): PlacedLabel[] {
  const axis = { labels, center, left, right }
  const widest = Math.max(0, ...labels.map((label) => textWidth(label)))
  let every = Math.max(1, Math.ceil((widest + LABEL_GAP) / Math.max(step, 1)))
  let result = everyNth(axis, every)
  while (result.dropped && every < labels.length) {
    every += 1
    result = everyNth(axis, every)
  }
  return result.kept
}

/** Bars of one slot: their width, the gap between them and where the first one starts. */
export interface BarSlot {
  width: number
  gap: number
  offset: number
}

/** A bar's widest: thin marks, the air of a slot left as air. */
const BAR_MAX = 24

/**
 * The bars of `count` series side by side in a slot `step` wide: at most 24 px each, a fifth of
 * the slot left as air, 2 px of the surface between neighbours where there is room (1 px in a
 * narrow slot, none in a slot too narrow for it), centred in the slot.
 */
export function barSlot(step: number, count: number): BarSlot {
  const n = Math.max(1, count)
  const gap = n === 1 ? 0 : step >= 12 ? 2 : step >= 6 ? 1 : 0
  const room = step >= 6 ? step * 0.8 : step
  const width = Math.max(1, Math.min(BAR_MAX, (room - gap * (n - 1)) / n))
  const used = width * n + gap * (n - 1)
  return { width, gap, offset: (step - used) / 2 }
}

/** A bar's data end: rounded 4 px (less on a thin or a short bar), square at the zero line. */
const BAR_RADIUS = 4

/**
 * The outline of a bar from the zero line `base` to its data end `end`, the corners at that end
 * rounded: up for a value above zero (`end` above `base`), down for one below it.
 */
export function barPath(x: number, width: number, end: number, base: number): string {
  const down = end > base
  const r = Math.max(0, Math.min(BAR_RADIUS, width / 2, Math.abs(base - end)))
  const corner = down ? end - r : end + r
  const sweep = down ? 0 : 1
  return [
    `M${String(x)} ${String(base)}`,
    `V${String(corner)}`,
    `A${String(r)} ${String(r)} 0 0 ${String(sweep)} ${String(x + r)} ${String(end)}`,
    `H${String(x + width - r)}`,
    `A${String(r)} ${String(r)} 0 0 ${String(sweep)} ${String(x + width)} ${String(corner)}`,
    `V${String(base)}`,
    "Z",
  ].join(" ")
}

/** A hairline on whole pixels, so it draws one pixel wide, never two half-lit ones. */
export const crisp = (y: number) => Math.round(y) + 0.5

/** The least a bar of a value that is not zero reaches past the zero line's row. */
const BAR_MIN = 1

/**
 * Where the bar of `value` ends on the scale `y` ({@link barFromZero}): at the value's y, a pixel
 * past the zero line's row at least, above it for a value above zero and below it for one below;
 * on the row's upper edge for zero, which draws no bar.
 */
export function barEnd(value: number, y: (value: number) => number): number {
  const edge = Math.round(y(0))
  if (value > 0) return Math.min(y(value), edge - BAR_MIN)
  if (value < 0) return Math.max(y(value), edge + 1 + BAR_MIN)
  return edge
}

/**
 * The bar of `value` (not zero) on the scale `y`, from the zero line to the value's y: up from
 * the hairline's upper edge for a value above zero, down from its lower edge for one below, so
 * the zero line (drawn {@link crisp}) shows between the bars of both signs and neither covers it.
 * Either way the bar reaches a pixel past the hairline at least: a value near zero never draws as
 * none, nor one sign where the other shows.
 */
export function barFromZero(
  x: number,
  width: number,
  value: number,
  y: (value: number) => number,
): string {
  const edge = Math.round(y(0))
  return barPath(x, width, barEnd(value, y), value < 0 ? edge + 1 : edge)
}

/** The surface the crosshair keeps on either side of what it leaves room to. */
export const CROSSHAIR_GAP = 2

/** A stretch of the plot from `top` down to `bottom`, in px. */
export interface Stretch {
  top: number
  bottom: number
}

/** The stretch the crosshair leaves to the zero line at `zero`: its row, 2 px either side. */
export function zeroGap(zero: number): Stretch {
  const line = crisp(zero)
  return { top: line - 0.5 - CROSSHAIR_GAP, bottom: line + 0.5 + CROSSHAIR_GAP }
}

/**
 * The crosshair at `x` down the plot's `span`, broken where a gap lies: around the zero line with
 * 2 px of the surface on either side ({@link zeroGap}), since the two hairlines take the same
 * stroke and the zero line stands apart by reading unbroken across the plot, and around a
 * reference line's words it would cross, so it never runs through them.
 */
export function crosshairPath(x: number, span: Stretch, gaps: readonly Stretch[]): string {
  const parts: string[] = []
  let from = span.top
  for (const gap of [...gaps].sort((a, b) => a.top - b.top)) {
    const to = Math.min(gap.top, span.bottom)
    if (to > from) parts.push(`M${String(x)} ${String(from)} V${String(to)}`)
    from = Math.max(from, gap.bottom)
  }
  if (span.bottom > from) parts.push(`M${String(x)} ${String(from)} V${String(span.bottom)}`)
  return parts.join(" ")
}

/**
 * A line through `points`, broken where a point has no value (`null`): a gap, never a line
 * drawn through a number nobody read. A point alone between two gaps is a dot of its own.
 */
export function linePath(points: readonly ({ x: number; y: number } | null)[]): string {
  const parts: string[] = []
  let drawing = false
  for (const point of points) {
    if (!point) {
      drawing = false
      continue
    }
    parts.push(`${drawing ? "L" : "M"}${String(point.x)} ${String(point.y)}`)
    drawing = true
  }
  return parts.join(" ")
}

/** The values an axis covers, from its lowest to its highest; zero always among them. */
export interface Span {
  min: number
  max: number
}

/**
 * The plot's value axis: a value's y with the span's `min` at the plot's `foot` and its `max`
 * `height` above it, a value below zero under the zero line. The axis spans every value it draws
 * (its ticks do), so nothing is clamped: a value is never drawn as another.
 */
export function scaleY(
  { min, max }: Span,
  foot: number,
  height: number,
): (value: number) => number {
  const span = max > min ? max - min : 1
  return (value) => foot - ((value - min) / span) * height
}
