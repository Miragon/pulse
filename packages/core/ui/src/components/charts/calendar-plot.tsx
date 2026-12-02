import { useUiLocale, useUiMessages } from "../../locale/locale-provider.js"
import { cn } from "../../lib/utils.js"
import type { ChartPoint, ChartUnit } from "../../format/chart-types.js"
import { isAtLeast } from "./bound-marks.js"
import { cellOfDay, dayAt, type CalendarDays } from "./calendar-days.js"
import {
  MONTH_BAND,
  placeMonths,
  type CalendarGeometry,
  type MonthLabel,
} from "./calendar-labels.js"
import { PlotSvg } from "./chart-frame.js"
import { TOOLTIP } from "./chart-parts.js"
import { PLOT } from "./chart-series.js"
import { valueTextAt } from "./chart-values.js"
import { bandOf, type HeatBand, type HeatRamp } from "./heat-bands.js"
import {
  ActiveRing,
  HatchPattern,
  HeatCell,
  HeatSwatch,
  RowAxis,
  useHatchId,
} from "./heat-cells.js"
import { GUTTER_GAP, tooltipPlace, type CellAt } from "./heat-layout.js"

/**
 * The drawing of a `HeatCalendar`: the weekdays in a gutter that stays while the weeks scroll,
 * the month labels over the weeks, a heat grid's cell per day of the range (none for a day
 * before or after it), the active day's ring, and its tooltip.
 */

/** What the drawing of a calendar reads: its days, their values' bands and its geometry. */
export interface CalendarDrawing {
  calendar: CalendarDays
  geometry: CalendarGeometry
  /** The range's days as the table rows them, each a point of one value, its label the day in full. */
  points: readonly ChartPoint[]
  bands: readonly HeatBand[]
  ramp: HeatRamp
  unit: ChartUnit
}

/** The value key a calendar's points keep their day's value under. */
export const VALUE = "value"

/** The weekdays beside the rows, in a gutter `gutter` px wide that does not scroll with the weeks. */
export function WeekdayGutter({
  weekdays,
  gutter,
  geometry,
  labelPx,
}: {
  weekdays: readonly { key: string; label: string }[]
  gutter: number
  geometry: CalendarGeometry
  labelPx: number
}) {
  return (
    <PlotSvg width={gutter} total={geometry.total}>
      <RowAxis
        rows={weekdays}
        room={gutter - GUTTER_GAP}
        top={geometry.top}
        rowStep={geometry.rowStep}
        labelPx={labelPx}
      />
    </PlotSvg>
  )
}

/**
 * The weeks: the month labels that fit over them, a cell per day of the range in its band (hatched
 * where its value is unknown), the active day ringed; as wide as its geometry, which a narrow
 * plot's scroll region shows a part of.
 */
export function CalendarWeeks({
  drawing,
  months,
  active,
  labelPx,
}: {
  drawing: CalendarDrawing
  months: readonly MonthLabel[]
  active: CellAt | null
  labelPx: number
}) {
  const hatch = useHatchId()
  const { calendar, geometry } = drawing
  const left = (column: number) => geometry.cell({ row: 0, column }).x
  return (
    <div style={{ width: geometry.width }}>
      <PlotSvg width={geometry.width} total={geometry.total}>
        <HatchPattern id={hatch} />
        <g data-slot="heat-month-axis">
          {placeMonths(months, left, geometry.width, labelPx).map((month) => (
            <text key={month.column} x={month.x} y={MONTH_BAND - 6} className={PLOT.label}>
              {month.text}
            </text>
          ))}
        </g>
        {drawing.points.map((point, i) => (
          <HeatCell
            key={point.key}
            box={geometry.cell(cellOfDay(calendar, calendar.first + i))}
            ramp={drawing.ramp}
            step={bandOf(drawing.bands, point.values[VALUE] ?? null, drawing.unit)?.step ?? null}
            hatch={hatch}
            atLeast={isAtLeast(point.values[VALUE])}
          />
        ))}
        {active && <ActiveRing box={geometry.cell(active)} />}
      </PlotSvg>
    </div>
  )
}

/**
 * The active day's figures beside it: the day in full, then its value beside its band's key, as
 * its row of the table reads; none while the day is scrolled out of view. `gutter` and `scroll`
 * place the weeks' drawing in the plot `width` wide.
 */
export function CalendarTooltip({
  drawing,
  active,
  digits,
  view,
}: {
  drawing: CalendarDrawing
  active: CellAt | null
  digits: number
  view: { gutter: number; scroll: number; width: number }
}) {
  const words = useUiMessages()
  const locale = useUiLocale()
  const day = active ? dayAt(drawing.calendar, active) : null
  const point = day === null ? undefined : drawing.points[day - drawing.calendar.first]
  if (!active || !point) return null
  const box = drawing.geometry.cell(active)
  const x = view.gutter + box.x - view.scroll
  const middle = x + box.width / 2
  if (middle < view.gutter || middle > view.width) return null
  const value = point.values[VALUE] ?? null
  const place = tooltipPlace({ ...box, x }, view.width, drawing.geometry.total, active.row < 3.5)
  return (
    <div
      aria-hidden="true"
      data-slot="chart-tooltip"
      className={cn(TOOLTIP, "max-w-[calc(50%-0.5rem)]")}
      style={place}
    >
      <p className="m-0 font-semibold break-words">{point.label}</p>
      <p className="m-0 flex items-center gap-1.5">
        <HeatSwatch
          ramp={drawing.ramp}
          step={bandOf(drawing.bands, value, drawing.unit)?.step ?? null}
        />
        <span className="font-semibold tabular-nums">
          {valueTextAt(value, drawing.unit, words, { locale, digits }).shown}
        </span>
      </p>
    </div>
  )
}
