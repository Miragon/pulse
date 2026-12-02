import { localeTag } from "../../format/locale.js"
import { DAY_MS, type CalendarDays, cellOfDay } from "./calendar-days.js"
import { LABEL_GAP, textWidth } from "./chart-layout.js"
import { POINT_AXIS } from "./chart-parts.js"
import {
  heatGeometry,
  RING_ROOM,
  rowStepOf,
  type CellAt,
  type CellBox,
  type HeatGeometry,
} from "./heat-layout.js"

/**
 * A `HeatCalendar`'s words and room: the locale its dates are written in, the weekdays beside the
 * rows, the months over the weeks, a day in full for the tooltip and the table, and the weeks laid
 * out on the heat grid's cells, a narrow plot's year scrolling sideways. Pure, so the words are
 * tested in English and German and the room at 360 and 1240 px without a browser.
 */

/**
 * The tag a calendar writes its dates in: the formatters' own (`en-GB`, set with
 * `setFormatLocale`) where it speaks the view's language, else the view's (`en`), so its weeks
 * start, and its dates read, as the page's other dates do.
 */
export function calendarTag(view: string): string {
  const tag = localeTag()
  try {
    return tag && new Intl.Locale(tag).language === new Intl.Locale(view).language ? tag : view
  } catch {
    return view
  }
}

/** A formatter of day numbers' dates in UTC, where a day number's midnight lies: no zone moves it. */
const dayFormat = (tag: string, options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(tag, { ...options, timeZone: "UTC" })
  return (day: number) => format.format(day * DAY_MS)
}

/** 1970-01-05, a Monday: the weekdays' names count from it. */
const A_MONDAY = 4

/**
 * The weekdays' short names from the week's first day (`weekStart`, 1 Monday to 7 Sunday), as the
 * rows run: `Sun`, `Mon` … in `en`, `Mo.` … `So.` in `de`.
 */
export function weekdayLabels(tag: string, weekStart: number) {
  const name = dayFormat(tag, { weekday: "short" })
  return Array.from({ length: 7 }, (_, row) => {
    const day = A_MONDAY + ((weekStart - 1 + row) % 7)
    return { key: String(day), label: name(day) }
  })
}

/** A day in full, as the tooltip and the table name it: `Saturday, March 14, 2026`. */
export const dayText = (tag: string) => dayFormat(tag, { dateStyle: "full" })

/** A month's short name over the week its first day falls in. */
export interface MonthLabel {
  column: number
  text: string
}

/**
 * The months a calendar names, each over the week its first day falls in, the range's first
 * month over the first week: `Mar`, `Apr` … in `en`, `März`, `Apr.` … in `de`.
 */
export function monthLabels(calendar: CalendarDays, tag: string): MonthLabel[] {
  const name = dayFormat(tag, { month: "short" })
  const months: MonthLabel[] = []
  for (let day = calendar.first; day <= calendar.last; day += 1) {
    if (day === calendar.first || new Date(day * DAY_MS).getUTCDate() === 1) {
      months.push({ column: cellOfDay(calendar, day).column, text: name(day) })
    }
  }
  return months
}

/** A placed month label: its left edge on the drawing. */
export interface PlacedMonth extends MonthLabel {
  x: number
}

/**
 * The month labels that fit, each from its week's left edge: from the last backwards, one that
 * would run past the drawing's `right` or into the next one kept left out (a month that starts in
 * the last week, a range's first days in a month of their own).
 */
export function placeMonths(
  months: readonly MonthLabel[],
  left: (column: number) => number,
  right: number,
  labelPx: number,
): PlacedMonth[] {
  const kept: PlacedMonth[] = []
  let edge = right + LABEL_GAP
  for (const month of [...months].reverse()) {
    const x = left(month.column)
    const end = x + textWidth(month.text, labelPx)
    if (end + LABEL_GAP > edge) continue
    kept.push({ ...month, x })
    edge = x
  }
  return kept.reverse()
}

/**
 * The month labels' line over the weeks: a heat grid's room for its column labels under its rows,
 * less the ring's room the weeks keep below their cells as well as above, so a calendar is as tall
 * as a grid of seven rows and `heatGridSkeletonHeight({ rows: 7 })` holds its room.
 */
export const MONTH_BAND = POINT_AXIS - RING_ROOM

/**
 * A week's least width: a 10 px cell and the 2 px between two, so a day keeps its edge, its ring
 * and its band; on a plot too narrow for a year at that width the weeks scroll sideways.
 */
export const WEEK_MIN = 12

/** A calendar's drawing: its weeks on the heat grid's cells, under the month labels' line. */
export interface CalendarGeometry extends HeatGeometry {
  /** The drawing's width: wider than the plot where its weeks scroll. */
  width: number
  /** Its height: the month labels' line, the seven rows and the ring's room around them. */
  total: number
}

/**
 * The weeks of a calendar in `room` px: as wide as the room shares, at least {@link WEEK_MIN} (a
 * year at 360 px scrolls) and at most a row's height, so a day's cell is never wider than tall.
 */
export function calendarGeometry(room: number, weeks: number, labelPx: number): CalendarGeometry {
  const share = (room - 2 * RING_ROOM) / Math.max(1, weeks)
  const step = Math.min(rowStepOf(labelPx), Math.max(WEEK_MIN, share))
  const width = 2 * RING_ROOM + weeks * step
  const grid = heatGeometry({ width, labelPx }, 7, weeks, RING_ROOM)
  const lower = (box: CellBox): CellBox => ({ ...box, y: box.y + MONTH_BAND })
  return {
    ...grid,
    top: grid.top + MONTH_BAND,
    foot: grid.foot + MONTH_BAND,
    cell: (at: CellAt) => lower(grid.cell(at)),
    cellAt: (x, y) => grid.cellAt(x, y - MONTH_BAND),
    width,
    total: grid.foot + MONTH_BAND + RING_ROOM,
  }
}
