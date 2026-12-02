import type { Count } from "../../format/index.js"
import type { HeatCalendarDay } from "../../format/chart-types.js"
import type { CellAt } from "./heat-layout.js"
import type { CellPath } from "./heat-keys.js"

/**
 * The days of a `HeatCalendar` (owner decision K7 of #768, 2026-11-30: a year in weeks, weeks as
 * columns, weekdays as rows): the page's dates as day numbers, the week's first day in the view's
 * locale, the cell each day takes and the day each cell holds, and the keys' path over them. Pure,
 * so a range, a leap year and a week that starts on Sunday or Monday are tested without a render.
 * The page counts its days; the kit never puts an instant into a day.
 */

/** A day's length: day numbers count whole days since 1970-01-01, a Thursday. */
export const DAY_MS = 86_400_000

/** The most days a calendar draws: a year, a leap year's too. */
const DAYS_MAX = 366

/** Monday as `Intl.Locale`'s week info names it (1 Monday to 7 Sunday), ISO 8601's first day. */
const MONDAY = 1

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * The day a date names (`2026-03-14`) as days since 1970-01-01, `null` for anything else: an
 * instant (`2026-03-14T00:00:00Z`), a day no month has (`2026-02-30`), a number.
 */
export function dayNumberOf(date: unknown): number | null {
  const match = typeof date === "string" ? DATE.exec(date) : null
  if (!match) return null
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number]
  const at = new Date(Date.UTC(year, month - 1, day))
  const same =
    at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day
  return same ? at.getTime() / DAY_MS : null
}

/** A day number's date, `2026-03-14`. */
export const dateOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10)

/** A day's weekday as `Intl.Locale` names it: 1 Monday to 7 Sunday. */
const weekdayOf = (day: number): number => ((((day + 3) % 7) + 7) % 7) + 1

/** What `Intl.Locale` says of a locale's week: an accessor in older engines, a method now. */
interface WeekInfo {
  firstDay?: number
}
type WithWeekInfo = Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo }

/**
 * The day a week starts on in the locale `tag` (1 Monday to 7 Sunday): Sunday in `en` and
 * `en-US`, Monday in `de` and `en-GB`, as `Intl.Locale`'s week info says (`getWeekInfo()`, the
 * `weekInfo` accessor of older engines); Monday, ISO 8601's, where the runtime says nothing.
 */
export function weekStartOf(tag: string): number {
  try {
    const locale = new Intl.Locale(tag) as WithWeekInfo
    const first = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay
    return first !== undefined && first >= 1 && first <= 7 ? first : MONDAY
  } catch {
    return MONDAY
  }
}

/** The days a calendar draws: from its `first` day to its `last`, in `weeks` columns from `start`. */
export interface CalendarDays {
  first: number
  last: number
  /** The first column's first day: the week's first day on or before `first`. */
  start: number
  weeks: number
  /** Each day's value by its day number, as the page gave it. */
  values: ReadonlyMap<number, Count>
}

/** A date of the page's as a day number, or a RangeError that names it. */
function dayOf(date: unknown): number {
  const day = dayNumberOf(date)
  if (day !== null) return day
  throw new RangeError(
    `A HeatCalendar takes each day as its date, such as 2026-03-14: ${JSON.stringify(date)} is none.`,
  )
}

/** The page's days by day number; a date given twice throws, since a day has one value. */
function valuesOf(days: readonly HeatCalendarDay[]): Map<number, Count> {
  const values = new Map<number, Count>()
  for (const { date, value } of days) {
    const day = dayOf(date)
    if (values.has(day))
      throw new RangeError(`A HeatCalendar takes one value a day: ${date} twice.`)
    values.set(day, value)
  }
  return values
}

/**
 * The range: the page's `from` and `to`, else its earliest and its latest day (never past the
 * other bound, so a `from` after every day draws from it), infinite where neither says a day.
 */
function rangeOf(values: ReadonlyMap<number, Count>, from?: string, to?: string) {
  const known = [...values.keys()]
  const lo = from === undefined ? undefined : dayOf(from)
  const hi = to === undefined ? undefined : dayOf(to)
  return {
    first: lo ?? Math.min(...known, hi ?? Infinity),
    last: hi ?? Math.max(...known, lo ?? -Infinity),
  }
}

/**
 * The calendar of `days` from `from` to `to` (each default the earliest and the latest day), its
 * weeks starting on `weekStart` (1 Monday to 7 Sunday): `null` where no day and no bound is given.
 * A day outside the range is left out. A date that names no day, a day given twice, a range that
 * ends before it starts or holds more than 366 days throws, so a page without types fails its
 * section alone, never drawing a wrong year.
 */
export function calendarDays(
  days: readonly HeatCalendarDay[],
  range: { from?: string; to?: string },
  weekStart: number,
): CalendarDays | null {
  const values = valuesOf(days)
  const { first, last } = rangeOf(values, range.from, range.to)
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null
  const span = last - first + 1
  if (span < 1 || span > DAYS_MAX) {
    throw new RangeError(
      `A HeatCalendar draws from 1 to ${String(DAYS_MAX)} days: ${dateOf(first)} to ${dateOf(last)} holds ${String(span)}.`,
    )
  }
  const start = first - ((weekdayOf(first) - weekStart + 7) % 7)
  return { first, last, start, weeks: Math.floor((last - start) / 7) + 1, values }
}

/** The cell a day takes: its weekday's row, its week's column. */
export const cellOfDay = (calendar: CalendarDays, day: number): CellAt => ({
  row: (day - calendar.start) % 7,
  column: Math.floor((day - calendar.start) / 7),
})

/** The day a cell holds, `null` for a cell before the first day or after the last: no cell. */
export function dayAt(calendar: CalendarDays, at: CellAt): number | null {
  const day = calendar.start + at.column * 7 + at.row
  return day >= calendar.first && day <= calendar.last ? day : null
}

/** How a key moves from a day: to a day of the range, the same day where it would leave it. */
type DayMove = (calendar: CalendarDays, day: number, toAll: boolean) => number

const DAY_MOVES: Readonly<Record<string, DayMove>> = {
  ArrowUp: (_, day) => day - 1,
  ArrowDown: (_, day) => day + 1,
  ArrowLeft: (_, day) => day - 7,
  ArrowRight: (_, day) => day + 7,
  Home: ({ first }, day, toAll) => (toAll ? first : first + ((day - first) % 7)),
  End: ({ last }, day, toAll) => (toAll ? last : last - ((last - day) % 7)),
}

/**
 * The keys over a calendar's days, a `HeatGrid`'s keys on its cells: up and down a day, left and
 * right a week, Home and End to the first and last day on the row (its weekday's first and last
 * week), with Ctrl or Cmd the calendar's first and last day; a key that would leave the range
 * stays. Focus arrives on the last day, the latest, which the plot shows first.
 */
export function calendarPath(calendar: CalendarDays | null): CellPath {
  if (!calendar) return { start: null, move: () => undefined, holds: () => false }
  const { first, last } = calendar
  return {
    start: cellOfDay(calendar, last),
    move: (from, key, toAll) => {
      const move = DAY_MOVES[key]
      const day = dayAt(calendar, from)
      if (!move || day === null) return undefined
      const to = move(calendar, day, toAll)
      return cellOfDay(calendar, to >= first && to <= last ? to : day)
    },
    holds: (at) => dayAt(calendar, at) !== null,
  }
}
