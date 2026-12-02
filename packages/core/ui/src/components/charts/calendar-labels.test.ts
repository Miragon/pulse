import { afterEach, describe, expect, it } from "vitest"
import { setFormatLocale } from "../../format/locale.js"
import { heatGridSkeletonHeight } from "./chart-skeleton.js"
import { calendarDays, dayNumberOf } from "./calendar-days.js"
import {
  calendarGeometry,
  calendarTag,
  dayText,
  MONTH_BAND,
  monthLabels,
  placeMonths,
  WEEK_MIN,
  weekdayLabels,
} from "./calendar-labels.js"

/**
 * A calendar's words and room without a render: the tag its dates take, the weekdays from the
 * week's first day and the months in English and German, a day in full, the month labels that
 * fit, and the weeks at 360 and 1240 px.
 */

afterEach(() => {
  setFormatLocale(undefined)
})

const day = (date: string) => dayNumberOf(date) ?? Number.NaN
const utc = (tag: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(tag, { ...options, timeZone: "UTC" })

describe("calendarTag", () => {
  it("takes the formatters' tag where it speaks the view's language, else the view's", () => {
    expect(calendarTag("en")).toBe("en")
    setFormatLocale({ language: "en", locale: "en-GB" })
    expect(calendarTag("en")).toBe("en-GB")
    expect(calendarTag("de")).toBe("de")
    setFormatLocale({ language: "en", locale: "not a tag" })
    expect(calendarTag("en")).toBe("en")
  })
})

describe("a calendar's words", () => {
  it("names the weekdays from the week's first day, as the rows run", () => {
    const weekday = (tag: string) => utc(tag, { weekday: "short" })
    // 2026-03-08 is a Sunday, 2026-03-09 a Monday.
    const sunday = Array.from({ length: 7 }, (_, i) =>
      weekday("en").format(Date.UTC(2026, 2, 8 + i)),
    )
    expect(weekdayLabels("en", 7).map((row) => row.label)).toEqual(sunday)
    const monday = Array.from({ length: 7 }, (_, i) =>
      weekday("de").format(Date.UTC(2026, 2, 9 + i)),
    )
    expect(weekdayLabels("de", 1).map((row) => row.label)).toEqual(monday)
    expect(new Set(weekdayLabels("de", 1).map((row) => row.key)).size).toBe(7)
  })

  it("writes a day in full in the view's language, the same day in every time zone", () => {
    expect(dayText("en")(day("2026-03-14"))).toBe("Saturday, March 14, 2026")
    expect(dayText("de")(day("2026-03-14"))).toBe("Samstag, 14. März 2026")
  })

  it("names each month over the week its first day falls in, the range's first over the first week", () => {
    const calendar = calendarDays([], { from: "2026-03-14", to: "2026-06-02" }, 1)
    if (!calendar) throw new Error("no calendar")
    const month = (tag: string, m: number) =>
      utc(tag, { month: "short" }).format(Date.UTC(2026, m, 1))
    // Monday-first weeks from 2026-03-09: April 1st in the fourth week, May 1st in the eighth,
    // June 1st in the thirteenth.
    expect(monthLabels(calendar, "en")).toEqual([
      { column: 0, text: month("en", 2) },
      { column: 3, text: month("en", 3) },
      { column: 7, text: month("en", 4) },
      { column: 12, text: month("en", 5) },
    ])
    expect(monthLabels(calendar, "de")[0]?.text).toBe(month("de", 2))
  })

  it("keeps the month labels that fit, the latest first, never past the drawing or into another", () => {
    const months = [
      { column: 0, text: "Mar" },
      { column: 1, text: "Apr" },
      { column: 5, text: "May" },
      { column: 9, text: "Jun" },
    ]
    const left = (column: number) => 2 + column * 12
    // June starts in the last week, whose 12 px leave no room for its name.
    expect(placeMonths(months, left, 2 + 10 * 12, 13).map((m) => m.text)).toEqual(["Apr", "May"])
    expect(placeMonths(months, left, 400, 13)).toEqual([
      { column: 1, text: "Apr", x: 14 },
      { column: 5, text: "May", x: 62 },
      { column: 9, text: "Jun", x: 110 },
    ])
  })
})

describe("calendarGeometry", () => {
  it("gives a year's weeks 12 px each on a narrow plot, wider than its room, so they scroll", () => {
    const narrow = calendarGeometry(320, 53, 13)
    expect(narrow.columnStep).toBe(WEEK_MIN)
    expect(narrow.width).toBe(4 + 53 * 12)
    expect(narrow.width).toBeGreaterThan(320)
    expect(narrow.cell({ row: 0, column: 0 })).toEqual({
      x: 3,
      y: MONTH_BAND + 3,
      width: 10,
      height: 22,
    })
  })

  it("shares a wide plot among the weeks, a day's cell never wider than tall", () => {
    const wide = calendarGeometry(1200, 53, 13)
    expect(wide.width).toBeCloseTo(1200, 6)
    expect(wide.columnStep).toBeGreaterThan(22)
    const roomy = calendarGeometry(1800, 53, 13)
    expect(roomy.columnStep).toBe(24)
    expect(roomy.width).toBeLessThan(1800)
    const cell = roomy.cell({ row: 6, column: 52 })
    expect(cell.width).toBe(cell.height)
    expect(roomy.cellAt(cell.x + 1, cell.y + 1)).toEqual({ row: 6, column: 52 })
  })

  it("is as tall as a heat grid of seven rows, so its skeleton holds the room", () => {
    // The legend's line (13 px at a line height of 1.5) and its gap of 8 px above the drawing.
    const legend = 13 * 1.5 + 8
    const total = calendarGeometry(1200, 53, 13).total
    expect(heatGridSkeletonHeight({ rows: 7 })).toBe(Math.ceil(legend + total))
    expect(calendarGeometry(320, 53, 13).total).toBe(calendarGeometry(0, 0, 13).total)
    expect(calendarGeometry(320, 53, 26).total).toBeGreaterThan(calendarGeometry(320, 53, 13).total)
  })
})
