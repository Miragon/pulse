import type { ChartSeries } from "../../format/chart-types.js"
import { isRedKind, rampSeriesFindings } from "../../format/ramp-series.js"

/**
 * Which colour each series takes, in one fixed order: the first series on the blue ramp
 * `--chart-1`, the second `--chart-2`, told apart by lightness (theme.css documents the steps
 * and `chart-ramp.test.ts` measures them in light and dark), and a red series (open incidents,
 * or the page's alarm) in `--danger`, the one red. Never green, never another tone. Under forced
 * colours the browser repaints nothing in an SVG, so each slot names its system colours: the
 * first in CanvasText, the second hollow (Canvas inside a CanvasText edge on a bar, dashed on a
 * line), the red one in Highlight.
 */
export type SeriesSlot = "first" | "second" | "danger"

/** A series with the slot its colour comes from. */
export interface SlottedSeries extends ChartSeries {
  slot: SeriesSlot
}

/**
 * The series in their given order, each with its slot. A chart takes at most two series on the
 * ramp and any number of incident series, or the page's one alarm series instead; a third series
 * on the ramp would fall below 3:1 on light or drop the lightness that tells it apart, and an
 * alarm beside another red series would read as it, so either throws, in the words of the ramp
 * check of `./format` (`rampSeriesFindings`, the rule's one home): split the chart into small
 * multiples of a `ChartGroup`, on one value axis, or show the shares as `MeterRows`.
 */
export function slotSeries(chart: string, series: readonly ChartSeries[]): SlottedSeries[] {
  const past = rampSeriesFindings(series, chart).find((finding) => finding.rule !== "kind")
  if (past) throw new RangeError(past.message)
  let ramp = 0
  return series.map((s) => {
    if (isRedKind(s.kind)) return { ...s, slot: "danger" as const }
    ramp += 1
    return { ...s, slot: ramp === 1 ? ("first" as const) : ("second" as const) }
  })
}

/** A bar's fill, and a legend swatch's, per slot. */
export const BAR_FILL: Readonly<Record<SeriesSlot, string>> = {
  first: "fill-chart-1 forced-colors:fill-[CanvasText]",
  second: "fill-chart-2 forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText]",
  danger: "fill-danger forced-colors:fill-[Highlight]",
}

/** A line's stroke, and a legend key's, per slot. */
export const LINE_STROKE: Readonly<Record<SeriesSlot, string>> = {
  first: "stroke-chart-1 forced-colors:stroke-[CanvasText]",
  second: "stroke-chart-2 forced-colors:stroke-[CanvasText]",
  danger: "stroke-danger forced-colors:stroke-[Highlight]",
}

/** A line's dot (the hovered point, a point alone between gaps), per slot. */
export const DOT_FILL: Readonly<Record<SeriesSlot, string>> = {
  first: "fill-chart-1 forced-colors:fill-[CanvasText]",
  second: "fill-chart-2 forced-colors:fill-[CanvasText]",
  danger: "fill-danger forced-colors:fill-[Highlight]",
}

/**
 * The second series' line is dashed in every mode: on one hue, lightness alone parts two lines
 * less than two hues would, so the dash is the second channel.
 */
export const LINE_DASH: Readonly<Record<SeriesSlot, string | undefined>> = {
  first: undefined,
  second: "6 4",
  danger: undefined,
}

/**
 * A meter row's fill, per slot (a row is on the ramp's first step or red: an incident, or the
 * page's alarm). Under forced colours theme.css paints every row's fill CanvasText and its
 * track's outline, as a progress bar's: a row names what it counts, so its colour tells nothing
 * its words do not.
 */
export const METER_FILL: Readonly<Record<"first" | "danger", string>> = {
  first: "bg-chart-1",
  danger: "bg-danger",
}

/**
 * The quiet parts of a plot: the grid and the crosshair in hairlines (the zero line stronger),
 * the labels, the hovered group's band, the 2 px ring of the surface around a dot and a reference
 * line's words, and the ground of the surface under a reference line. The band lies under the
 * hovered bars, so it is a surface the series keep 3:1 on (`--muted`, a meter's track, in
 * `ROLE_CONTRAST_PAIRS`), never the hover's `--accent`, on which the second series is not. A
 * reference line takes the zero line's neutral hairline, no ramp step and no tone, told apart from
 * it and the crosshair by {@link REFERENCE_DASH} in every mode, on its ground, so it reads over a
 * bar too: one pixel row high as the line, so a line one row beside it, the zero line too, keeps
 * its ink.
 * Stroke widths are classes: the kit's `strokeWidth` attribute is the Lucide stroke's
 * (`ICON_STROKE`).
 */
export const PLOT = {
  grid: "stroke-border stroke-1 forced-colors:stroke-[GrayText]",
  zero: "stroke-muted-foreground stroke-1 forced-colors:stroke-[CanvasText]",
  label: "fill-muted-foreground text-small tabular-nums forced-colors:fill-[CanvasText]",
  band: "fill-muted forced-colors:fill-[Canvas] forced-colors:stroke-[Highlight]",
  crosshair: "stroke-muted-foreground stroke-1 forced-colors:stroke-[CanvasText]",
  ring: "stroke-card stroke-2 forced-colors:stroke-[Canvas]",
  ground: "stroke-card stroke-1 forced-colors:stroke-[Canvas]",
  reference: "stroke-muted-foreground stroke-1 forced-colors:stroke-[CanvasText]",
} as const

/**
 * A lower bound's arrow (`{ atLeast }`, `bound-marks.ts`): filled in the foreground, the strongest
 * neutral, which no slot takes (the ramp's two steps, the danger tone; never a status), as an SVG
 * attribute, so no class is new for it; filled, never a ring. High contrast turns the muted
 * foreground into the foreground, so there the zero line, the crosshair and a reference line share
 * its colour, and its shape and its ground tell it apart.
 */
export const BOUND_FILL = "var(--foreground)"

/**
 * The arrow's ground and its forced colours: the ring's surface 1 px around it (its stroke, painted
 * under its fill), so it reads over a bar, a line or a cell in every mode; under forced colours
 * GrayText on the canvas, which no slot takes either (CanvasText, the canvas inside a CanvasText
 * edge, Highlight) and the grid's hairlines draw in.
 */
export const BOUND_MARK =
  "stroke-card stroke-2 forced-colors:stroke-[Canvas] forced-colors:fill-[GrayText]"

/**
 * The arrow's fill where it lies on a filled mark (`BoundArrow.onMark`: a bar of the first series
 * or a red one, the incidents or the alarm, below zero, a heat cell of the strongest bands): cut
 * out of the mark in the surface, the card, which stands off the ramp's first two steps and the
 * danger tone by 3:1 at least where the foreground does not (on `--chart-1` in dark), as an SVG
 * attribute.
 */
export const BOUND_CUT_FILL = "var(--card)"

/**
 * The arrow's classes on a filled mark: as {@link BOUND_MARK} in every mode but forced colours,
 * which paint that mark CanvasText or Highlight, on which GrayText would read as its ground's
 * outline alone, hollow; there it is cut out of the mark in the canvas, its ground in CanvasText.
 * No class is new for it.
 */
export const BOUND_ON_MARK =
  "stroke-card stroke-2 forced-colors:stroke-[CanvasText] forced-colors:fill-[Canvas]"

/**
 * A reference line's dash, one no series takes ({@link LINE_DASH}) and the grid, the zero line
 * and the crosshair never do (they are solid): short dashes on the hairline, as a threshold
 * reads, in every mode, forced colours too, where every line of the plot is CanvasText.
 */
export const REFERENCE_DASH = "4 3"

/** A line's width, as a class (see {@link PLOT}). */
export const LINE_WIDTH = "stroke-2"
