import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react"
import { useUiLocale, useUiMessages } from "../../locale/locale-provider.js"
import { cn } from "../../lib/utils.js"
import { chartValueOf } from "../../format/index.js"
import type { ChartPoint, ChartUnit, HeatCalendarDay } from "../../format/chart-types.js"
import { calendarDays, calendarPath, dateOf, dayAt, weekStartOf } from "./calendar-days.js"
import {
  calendarGeometry,
  calendarTag,
  dayText,
  monthLabels,
  weekdayLabels,
} from "./calendar-labels.js"
import {
  CalendarTooltip,
  CalendarWeeks,
  VALUE,
  WeekdayGutter,
  type CalendarDrawing,
} from "./calendar-plot.js"
import { ChartTable, PLOT_TARGET, useChartWidth } from "./chart-parts.js"
import { heatBands, heatDigits, heatRampOf, type HeatRamp } from "./heat-bands.js"
import { HeatLegend } from "./heat-cells.js"
import { useActiveCell } from "./heat-keys.js"
import { RING_ROOM, rowGutter, type CellAt, type CellBox } from "./heat-layout.js"

export interface HeatCalendarProps {
  /**
   * What the days count ("Orders per day"): the calendar's accessible name, the caption of its
   * table and the head of the table's value column.
   */
  label: string
  /**
   * The days, each its date (`2026-03-14`) and its value, in any order: a day of the range the
   * page gives no value for is unknown, hatched, never a 0; a day outside the range is left out.
   */
  days: readonly HeatCalendarDay[]
  /** The first day drawn, `2026-01-01`; default the earliest of `days`. */
  from?: string
  /** The last day drawn, at most 366 days after `from`; default the latest of `days`. */
  to?: string
  /** What the values are; default counts. */
  unit?: ChartUnit
  /**
   * The red bands, the one red a chart draws: `"incident"` where the days count open incidents,
   * `"alarm"` where they count what the page alarms on (late shipments a day), named by `label`.
   * Every other calendar takes the blue ramp; another kind, or a red one in a unit other than
   * counts, throws.
   */
  kind?: "incident" | "alarm"
  className?: string
}

/**
 * The calendar's days, words and bands, kept while its data and its locale stay, so a year's
 * dates are written once, never on every move of the pointer: the range's days as the table's
 * points (each day in full, its value as the page gave it or unknown), the weekdays from the
 * locale's first day, the months, and the bands of the values.
 */
function useCalendarModel({ days, from, to, unit = "count" }: HeatCalendarProps, tag: string) {
  return useMemo(() => {
    const weekStart = weekStartOf(tag)
    const calendar = calendarDays(days, { from, to }, weekStart)
    const full = dayText(tag)
    const points: ChartPoint[] = []
    for (let day = calendar?.first ?? 0; calendar && day <= calendar.last; day += 1) {
      const value = calendar.values.get(day) ?? null
      points.push({ key: dateOf(day), label: full(day), values: { [VALUE]: value } })
    }
    const values = points.map((point) => chartValueOf(point.values[VALUE] ?? null))
    const bands = heatBands(values, unit)
    return {
      calendar,
      points,
      bands,
      digits: heatDigits(bands),
      unknown: values.includes(null),
      weekdays: weekdayLabels(tag, weekStart),
      months: calendar ? monthLabels(calendar, tag) : [],
    }
  }, [days, from, to, unit, tag])
}

/** A calendar's days, words and bands for one data and locale ({@link useCalendarModel}). */
type CalendarModel = ReturnType<typeof useCalendarModel>

/** Scrolls the weeks to their end: a narrow plot shows the year's latest week first. */
function scrollToEnd(element: HTMLElement | null) {
  if (element) element.scrollLeft = element.scrollWidth
}

/**
 * Scrolls the weeks the least that shows a day from its `left` to its `right` edge, with its
 * ring's room around it.
 */
function keepInView(element: HTMLElement | null, left: number, right: number) {
  if (!element) return
  if (left - RING_ROOM < element.scrollLeft) element.scrollLeft = left - RING_ROOM
  else if (right + RING_ROOM > element.scrollLeft + element.clientWidth) {
    element.scrollLeft = right + RING_ROOM - element.clientWidth
  }
}

/** What the weeks' region draws from: the calendar's model, its ramp and unit, its measured room. */
interface RegionProps {
  model: CalendarModel
  ramp: HeatRamp
  unit: ChartUnit
  label: string
  width: number | null
  labelPx: number
}

/**
 * The weeks laid out beside the weekdays' gutter at the measured `width` (none before it is
 * measured, the drawing's height held), what they draw, and the day's cell under a point of the
 * weeks' drawing (`null` where no day of the range is).
 */
function weeksOf(props: RegionProps) {
  const { model, width, labelPx } = props
  const { calendar } = model
  const gutter = width
    ? rowGutter(
        model.weekdays.map((day) => day.label),
        width,
        labelPx,
      )
    : 0
  const geometry = width ? calendarGeometry(width - gutter, calendar?.weeks ?? 0, labelPx) : null
  const dayCellAt = (x: number, y: number) => {
    const at = geometry?.cellAt(x, y)
    return at && calendar && dayAt(calendar, at) !== null ? at : null
  }
  const drawing: CalendarDrawing | null =
    calendar && geometry ? { ...props, ...model, calendar, geometry } : null
  const total = (geometry ?? calendarGeometry(0, 0, labelPx)).total
  return { gutter, geometry, dayCellAt, drawing, total }
}

/** The active day's handlers ({@link useActiveCell}). */
type DayHandlers = ReturnType<typeof useActiveCell>["handlers"]

/**
 * The weeks' handlers, the active day's with the weeks following it: each key, and a focus no
 * press gave, brings the `active` day into view (its `box` on the weeks' drawing), the last day
 * where none is, also a day of the same week, or the same day, where the weeks were scrolled
 * since. The pointer never moves the weeks: it shows the day under it, which is in view, and a
 * press that focuses them keeps what it showed, nothing over a place of no day, so the last day
 * comes with the first key. A press is its mousedown's task alone, the task its focus comes in,
 * for a mouse and a tap alike: a touch that is no tap sends no mousedown, and a mousedown no focus
 * follows leaves nothing for a later focus.
 */
function useFollowing(
  handlers: DayHandlers,
  scroller: RefObject<HTMLDivElement | null>,
  active: CellAt | null,
  box: CellBox | null,
) {
  const follow = useRef(false)
  const pressed = useRef(false)
  const left = box?.x ?? null
  const right = box ? box.x + box.width : null
  useLayoutEffect(() => {
    if (follow.current && left !== null && right !== null) {
      keepInView(scroller.current, left, right)
    }
  }, [scroller, active, left, right])
  const pointed = (event: PointerEvent<HTMLElement>) => {
    follow.current = false
    handlers.onPointerMove(event)
  }
  return {
    ...handlers,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      follow.current = true
      handlers.onKeyDown(event)
    },
    onFocus: () => {
      follow.current = !pressed.current
      pressed.current = false
      if (!follow.current) return
      if (left !== null && right !== null) keepInView(scroller.current, left, right)
      handlers.onFocus()
    },
    onMouseDown: () => {
      pressed.current = true
      setTimeout(() => {
        pressed.current = false
      })
    },
    onPointerDown: pointed,
    onPointerMove: pointed,
  }
}

/**
 * The weekdays and the weeks' scroll region, one tab stop named by the calendar, and the active
 * day's tooltip; the weeks start at their latest whenever their width changes.
 */
function CalendarRegion(props: RegionProps) {
  const { model, width, labelPx } = props
  const scroller = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState(0)
  const { gutter, geometry, dayCellAt, drawing, total } = weeksOf(props)
  const { active, handlers } = useActiveCell(calendarPath(model.calendar), (x, y) =>
    dayCellAt(x + (scroller.current?.scrollLeft ?? 0), y),
  )
  const box = geometry && active ? geometry.cell(active) : null
  const following = useFollowing(handlers, scroller, active, box)
  const drawn = geometry?.width
  useLayoutEffect(() => scrollToEnd(scroller.current), [drawn])
  return (
    <>
      {geometry && (
        <WeekdayGutter
          weekdays={model.weekdays}
          gutter={gutter}
          geometry={geometry}
          labelPx={labelPx}
        />
      )}
      <div
        ref={scroller}
        role="group"
        aria-label={props.label}
        tabIndex={0}
        className={cn(PLOT_TARGET, "min-w-0 flex-1 overflow-x-auto overflow-y-hidden")}
        style={{ minHeight: total }}
        {...following}
        onScroll={(event) => setScroll(event.currentTarget.scrollLeft)}
      >
        {drawing && (
          <CalendarWeeks
            drawing={drawing}
            months={model.months}
            active={active}
            labelPx={labelPx}
          />
        )}
      </div>
      {drawing && width !== null && (
        <CalendarTooltip
          drawing={drawing}
          active={active}
          digits={model.digits}
          view={{ gutter, scroll, width }}
        />
      )}
    </>
  )
}

/**
 * A calendar of a year in weeks in the Pulse look, React and SVG, on the heat grid's cells: a
 * column per week and a row per weekday from the week's first day in the view's locale (Sunday in
 * `en`, Monday in `de` and `en-GB`), up to 53 weeks of the range (54 where a range of 366 days
 * starts on a week's last day), the months named over the weeks, each day of the range a cell in
 * one of at most five bands of the blue ramp from zero to the highest value (the red bands for
 * `kind: "incident"` and `"alarm"`), an unknown day hatched, a day outside the range no cell at
 * all. A legend above names each band's bounds; a lower bound draws in its bound's band with an
 * arrow up in its cell where the cell has the room. The weeks are one tab stop: hovering a day, or
 * the arrow keys (up and down a day, left and right a week), Home and End on it (with Ctrl or Cmd
 * its first and last day), shows the day's date and exact figure in a tooltip; a screen reader
 * reads its table, a row per day. Where the plot is too narrow for its weeks at 12 px each (a year
 * at 360 px), they scroll sideways in that one named region, the weekdays staying beside them and
 * the latest week in view first, so the page never does; the pointer never moves them.
 */
export function HeatCalendar(props: HeatCalendarProps) {
  const { label, kind, unit = "count", className } = props
  const ramp = heatRampOf(label, kind, unit, "HeatCalendar")
  const words = useUiMessages()
  const model = useCalendarModel(props, calendarTag(useUiLocale()))
  const [attach, width, labelPx] = useChartWidth()
  return (
    <div data-slot="heat-calendar" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <HeatLegend
        bands={model.bands}
        ramp={ramp}
        unit={unit}
        digits={model.digits}
        unknown={model.unknown}
      />
      <div ref={attach} className="relative flex min-w-0">
        <CalendarRegion
          model={model}
          ramp={ramp}
          unit={unit}
          label={label}
          width={width}
          labelPx={labelPx}
        />
      </div>
      <ChartTable
        label={label}
        categoryLabel={words.chart.day}
        series={[{ key: VALUE, label }]}
        points={model.points}
        unit={unit}
        digits={model.digits}
      />
    </div>
  )
}
