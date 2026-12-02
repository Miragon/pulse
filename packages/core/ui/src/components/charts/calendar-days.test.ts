import { afterEach, describe, expect, it, vi } from "vitest"
import {
  calendarDays,
  calendarPath,
  cellOfDay,
  dateOf,
  dayAt,
  dayNumberOf,
  weekStartOf,
} from "./calendar-days.js"

/**
 * A calendar's days without a render: dates as day numbers, the week's first day by locale, the
 * range and its weeks, the cell each day takes and the keys' path over the days.
 */

afterEach(() => {
  vi.unstubAllGlobals()
})

const SUNDAY = 7
const MONDAY = 1
const day = (date: string) => dayNumberOf(date) ?? Number.NaN
const days = (...dates: string[]) => dates.map((date) => ({ date, value: 1 }))

describe("dayNumberOf", () => {
  it("counts a date's days from 1970-01-01, and names no day for anything else", () => {
    expect(dayNumberOf("1970-01-01")).toBe(0)
    expect(dayNumberOf("2026-03-14")).toBe(20526)
    expect(dateOf(20526)).toBe("2026-03-14")
    expect(dayNumberOf("2028-02-29")).toBe(day("2028-02-28") + 1)
    expect(dateOf(day("1969-12-31"))).toBe("1969-12-31")
    for (const none of ["2026-02-29", "2026-13-01", "2026-03-14T00:00:00Z", "14.03.2026", ""]) {
      expect(dayNumberOf(none), none).toBeNull()
    }
    expect(dayNumberOf(20526)).toBeNull()
    expect(dayNumberOf(null)).toBeNull()
  })
})

describe("weekStartOf", () => {
  it("starts a week as the locale does: Sunday in en, Monday in de and en-GB, Saturday in ar-EG", () => {
    expect(weekStartOf("en")).toBe(SUNDAY)
    expect(weekStartOf("en-US")).toBe(SUNDAY)
    expect(weekStartOf("de")).toBe(MONDAY)
    expect(weekStartOf("en-GB")).toBe(MONDAY)
    expect(weekStartOf("ar-EG")).toBe(6)
  })

  it("starts on Monday, ISO 8601's, where a tag is none or the runtime says nothing", () => {
    expect(weekStartOf("")).toBe(MONDAY)
    vi.stubGlobal("Intl", { ...Intl, Locale: class {} })
    expect(weekStartOf("en")).toBe(MONDAY)
  })
})

describe("calendarDays", () => {
  it("spans the page's days without a range, and its weeks from the week's first day", () => {
    const calendar = calendarDays(days("2026-03-25", "2026-03-10"), {}, SUNDAY)
    expect(calendar).toMatchObject({
      first: day("2026-03-10"),
      last: day("2026-03-25"),
      start: day("2026-03-08"),
      weeks: 3,
    })
    expect(calendarDays(days("2026-03-10"), {}, MONDAY)?.start).toBe(day("2026-03-09"))
  })

  it("draws 2026 in 53 weeks either way, 366 days from a week's last day in 54", () => {
    const year = { from: "2026-01-01", to: "2026-12-31" }
    expect(calendarDays([], year, SUNDAY)?.weeks).toBe(53)
    expect(calendarDays([], year, MONDAY)?.weeks).toBe(53)
    // 2028 starts on a Saturday, the last day of a week from Sunday.
    const leap = { from: "2028-01-01", to: "2028-12-31" }
    expect(calendarDays([], leap, SUNDAY)?.weeks).toBe(54)
    expect(calendarDays([], leap, MONDAY)?.weeks).toBe(53)
    // Not a leap year alone: a year to the same date holds 366 days too, here from a Saturday.
    const rolling = { from: "2026-03-07", to: "2027-03-07" }
    expect(calendarDays([], rolling, SUNDAY)?.weeks).toBe(54)
    expect(calendarDays([], rolling, MONDAY)?.weeks).toBe(53)
    expect(calendarDays([], { from: "2026-03-08", to: "2027-03-08" }, MONDAY)?.weeks).toBe(54)
    // 365 days take 53 weeks at most, from any first day.
    for (let start = 0; start < 7; start += 1) {
      const from = dateOf(day("2026-01-01") + start)
      const to = dateOf(day(from) + 364)
      expect(calendarDays([], { from, to }, MONDAY)?.weeks).toBeLessThanOrEqual(53)
    }
  })

  it("takes the range's other bound where one is missing, and none without a day or a bound", () => {
    expect(calendarDays([], {}, MONDAY)).toBeNull()
    const from = calendarDays([], { from: "2026-03-10" }, MONDAY)
    expect([from?.first, from?.last]).toEqual([day("2026-03-10"), day("2026-03-10")])
    const to = calendarDays([], { to: "2026-03-10" }, MONDAY)
    expect([to?.first, to?.last]).toEqual([day("2026-03-10"), day("2026-03-10")])
    // A `from` after every day draws from it: the days before it are left out.
    const later = calendarDays(days("2026-03-01"), { from: "2026-03-10" }, MONDAY)
    expect(later?.last).toBe(day("2026-03-10"))
  })

  it("refuses a date that names no day, a day twice, a range backwards or past a year", () => {
    expect(() => calendarDays(days("2026-02-30"), {}, MONDAY)).toThrow(/"2026-02-30" is none/)
    expect(() => calendarDays(days("2026-03-01", "2026-03-01"), {}, MONDAY)).toThrow(/twice/)
    expect(() => calendarDays([], { from: "2026-03-10", to: "2026-03-09" }, MONDAY)).toThrow(
      /holds 0/,
    )
    expect(() => calendarDays([], { from: "2026-01-01", to: "2027-01-02" }, MONDAY)).toThrow(
      /2026-01-01 to 2027-01-02 holds 367/,
    )
    expect(calendarDays([], { from: "2028-01-01", to: "2028-12-31" }, MONDAY)?.weeks).toBe(53)
    expect(() => calendarDays([], { from: "today" }, MONDAY)).toThrow(/"today" is none/)
  })
})

describe("a calendar's cells", () => {
  const calendar = calendarDays([], { from: "2026-03-10", to: "2026-03-25" }, SUNDAY)
  if (!calendar) throw new Error("no calendar")
  const cell = (date: string) => cellOfDay(calendar, day(date))

  it("puts a day on its weekday's row in its week's column, and no day before or after the range", () => {
    expect(cell("2026-03-10")).toEqual({ row: 2, column: 0 })
    expect(cell("2026-03-25")).toEqual({ row: 3, column: 2 })
    expect(dayAt(calendar, { row: 2, column: 0 })).toBe(day("2026-03-10"))
    expect(dayAt(calendar, { row: 1, column: 0 })).toBeNull()
    expect(dayAt(calendar, { row: 4, column: 2 })).toBeNull()
  })

  it("walks the days on the keys: a day up and down, a week across, Home and End on the row", () => {
    const path = calendarPath(calendar)
    const walk = (from: string, key: string, toAll = false) =>
      dateOf(dayAt(calendar, path.move(cell(from), key, toAll) ?? cell(from)) ?? 0)
    expect(path.start).toEqual(cell("2026-03-25"))
    expect(walk("2026-03-14", "ArrowDown")).toBe("2026-03-15")
    expect(walk("2026-03-15", "ArrowUp")).toBe("2026-03-14")
    expect(walk("2026-03-11", "ArrowRight")).toBe("2026-03-18")
    expect(walk("2026-03-18", "ArrowLeft")).toBe("2026-03-11")
    expect(walk("2026-03-24", "Home")).toBe("2026-03-10")
    expect(walk("2026-03-11", "End")).toBe("2026-03-25")
    expect(walk("2026-03-14", "End")).toBe("2026-03-21")
    expect(walk("2026-03-20", "Home", true)).toBe("2026-03-10")
    expect(walk("2026-03-12", "End", true)).toBe("2026-03-25")
    // A key that would leave the range stays.
    expect(walk("2026-03-25", "ArrowDown")).toBe("2026-03-25")
    expect(walk("2026-03-20", "ArrowRight")).toBe("2026-03-20")
    expect(walk("2026-03-12", "ArrowLeft")).toBe("2026-03-12")
    expect(path.move(cell("2026-03-12"), "PageDown", false)).toBeUndefined()
    expect(path.move({ row: 0, column: 0 }, "ArrowDown", false)).toBeUndefined()
    expect([path.holds(cell("2026-03-12")), path.holds({ row: 0, column: 0 })]).toEqual([
      true,
      false,
    ])
  })

  it("offers no path without a day", () => {
    const none = calendarPath(null)
    expect(none.start).toBeNull()
    expect(none.move({ row: 0, column: 0 }, "ArrowDown", false)).toBeUndefined()
    expect(none.holds({ row: 0, column: 0 })).toBe(false)
  })
})
