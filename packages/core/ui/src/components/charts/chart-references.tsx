import { useMemo } from "react"
import { cn } from "../../lib/utils.js"
import { useUiLocale, useUiMessages } from "../../locale/locale-provider.js"
import type { ChartReference, ChartUnit } from "../../format/chart-types.js"
import { crisp, type Slots } from "./chart-layout.js"
import { PLOT, REFERENCE_DASH } from "./chart-series.js"
import { valueText } from "./chart-values.js"
import {
  LABEL_INSET,
  placeReferences,
  referenceLine,
  referencePath,
  type Box,
  type PlacedReference,
} from "./reference-layout.js"

/**
 * A chart's reference lines (a target, a limit): a neutral dashed hairline across the plot each
 * on a hairline of the surface, its words beside it or on it on the plot and in a row of the
 * chart's table, never in the legend. The words carry what the line is, the dash only sets it
 * apart from the zero line, the grid and the crosshair, so a line is drawn only with its words
 * and its words only with two dashes of it showing at least, in every mode, and spoken in the
 * chart's words.
 */

/** What a plot's references are laid out over: a drawing's props (`PlotProps`) hold it. */
export interface ReferencePlot {
  references: readonly ChartReference[]
  unit: ChartUnit
  /** The plot's slots: its left, where the value axis' gutter ends. */
  geometry: Pick<Slots, "left">
  /** The plot's right edge. */
  width: number
  /**
   * The plot's height and its foot: the words stay between its top grid line and its foot, and
   * words on a line at the top rise into the room above it (`plotTop`), up to the drawing's top.
   */
  height: number
  foot: number
  /** The value axis' ticks, whose hairlines the words keep clear of where they can. */
  ticks: readonly number[]
  /** The labels' size in px, as the page sets them (`useChartWidth`). */
  labelPx: number
}

/**
 * The plot's references on the scale `y`, each on its row with its words in the chart's unit
 * through the kit's formatters in the view's locale ("Target: 500", "Limit: €4,000.00"), placed
 * where they fit, clear of the plot's `marks` where a place allows, and cut short where the plot
 * is too narrow for them (on their line, to what leaves two dashes of it showing). One on the
 * zero line's row draws no line of its own: the zero line keeps its row unbroken, and the words
 * name it. Kept while what it reads stays: the references, their values as the chart writes
 * them, its words, the plot's room, `y` and `marks` (a plot keeps both while its scale and its
 * data stay), so a step of the keys or the pointer through the points places nothing again.
 */
export function usePlacedReferences(
  plot: ReferencePlot,
  y: (value: number) => number,
  marks: (box: Box) => boolean,
): PlacedReference[] {
  const words = useUiMessages()
  const locale = useUiLocale()
  const { references, width, height, foot, ticks, labelPx } = plot
  const { left } = plot.geometry
  // The values as the chart writes them, on every render: a duration's, a share's or a page's
  // number's follow the format locale too (`setFormatLocale`), which no prop carries.
  const shown = references
    .map(({ value }) => valueText(value, plot.unit, words, locale).shown)
    .join("\n")
  return useMemo(() => {
    const texts = shown.split("\n")
    const room = {
      left: left + LABEL_INSET,
      right: width,
      top: foot - height,
      roof: 0,
      foot,
      grid: ticks.map((tick) => crisp(y(tick))),
      zero: crisp(y(0)),
      marks,
      px: labelPx,
    }
    return placeReferences(
      references.map(({ value, label }, i) =>
        referenceLine(
          { label, value: texts[i] ?? "" },
          crisp(y(value)),
          room,
          words.chart.reference,
        ),
      ),
      room,
    )
  }, [references, shown, words, left, width, height, foot, ticks, labelPx, y, marks])
}

/**
 * The reference lines over the marks, each from the plot's left to its right on a ground of the
 * surface its own pixel row high (`PLOT.ground`), so the dash reads over a bar, a line or a
 * hairline in every mode and its gaps show the surface, while the rows beside it, the zero line's
 * among them, keep their ink; the dash broken under its own words where they sit on it; and their
 * words over everything, ringed in the surface. A reference whose words found no place draws
 * nothing.
 */
export function ReferenceMarks({
  placed,
  left,
  right,
}: {
  placed: readonly PlacedReference[]
  left: number
  right: number
}) {
  if (!placed.some((reference) => reference.label)) return null
  const lines = placed.flatMap((reference, i) =>
    reference.label && reference.dash ? [{ i, reference }] : [],
  )
  return (
    <g data-slot="chart-references">
      {lines.map(({ i, reference }) => (
        <path
          key={i}
          data-slot="chart-reference-ground"
          d={`M${String(left)} ${String(reference.y)} H${String(right)}`}
          fill="none"
          className={PLOT.ground}
        />
      ))}
      {lines.map(({ i, reference }) => (
        <path
          key={i}
          data-slot="chart-reference"
          d={referencePath(reference, { left, right })}
          fill="none"
          strokeDasharray={REFERENCE_DASH}
          className={PLOT.reference}
        />
      ))}
      {placed.map(({ label }, i) =>
        label ? (
          <text
            key={i}
            data-slot="chart-reference-label"
            x={label.x}
            y={label.baseline}
            textAnchor={label.anchor}
            paintOrder="stroke"
            strokeLinejoin="round"
            className={cn(PLOT.label, PLOT.ring)}
          >
            {label.text}
          </text>
        ) : null,
      )}
    </g>
  )
}

/**
 * The rows of a chart's table that name its references, after its points: each the page's label
 * and the value as a screen reader hears it ("Target: 500"), across every column, since a
 * reference holds for every series.
 */
export function ReferenceRows({
  references,
  columns,
  unit,
}: {
  references: readonly ChartReference[] | undefined
  columns: number
  unit: ChartUnit
}) {
  const words = useUiMessages()
  const locale = useUiLocale()
  if (!references?.length) return null
  return (
    <tfoot>
      {references.map((reference, i) => (
        <tr key={i}>
          <th scope="row" colSpan={columns}>
            {words.chart.reference({
              label: reference.label,
              value: valueText(reference.value, unit, words, locale).spoken,
            })}
          </th>
        </tr>
      ))}
    </tfoot>
  )
}
