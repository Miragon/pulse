// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { setFormatLocale } from "../../format/locale.js"
import { HeatCalendar, type HeatCalendarProps } from "./HeatCalendar.js"
import { BANDS, boxOf, cellsOf, dayBox, DAYS, FROM, num, TO } from "./heat-calendar.test-support.js"

/**
 * A HeatCalendar at a measured width: a cell per day of its range in its band, none outside it,
 * an unknown day hatched, the weekdays from the locale's first day, the months over the weeks,
 * the legend and a table of a row per day. happy-dom lays nothing out, so each test sets the
 * width the container measures; the keys and the tooltip are `heat-calendar-keys.test.tsx`'s,
 * a year on a narrow and a wide plot `heat-calendar-year.test.tsx`'s, the paint in each mode
 * `browser-heat-calendar.test.ts`'s.
 */

let width = 720

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setFormatLocale(undefined)
  width = 720
})

const LABEL = "Orders per day"
/** The no-break space the kit writes after `≥`. */
const NBSP = " "

const calendar = (props: Partial<HeatCalendarProps> = {}, locale = "en") =>
  render(
    <LocaleProvider locale={locale}>
      <HeatCalendar label={LABEL} days={DAYS} from={FROM} to={TO} {...props} />
    </LocaleProvider>,
  )

const legendOf = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="chart-legend"] li')].map((li) => li.textContent)
const textsOf = (container: HTMLElement, slot: string) =>
  [...container.querySelectorAll(`[data-slot="${slot}"] text`)].map((text) => text.textContent)
/** A cell's row and column in the weeks, from its box. */
const placeOf = (container: HTMLElement, index: number) => {
  const boxes = cellsOf(container).map(boxOf)
  const [first, box] = [boxes[0], boxes[index]]
  if (!first || !box) throw new Error("no cell")
  const step = num(boxes[7] ?? first, "x") - num(first, "x")
  return { x: num(box, "x"), y: num(box, "y"), step }
}

describe("HeatCalendar", () => {
  it("draws a cell per day of its range in its band, none before or after it", () => {
    const { container } = calendar()
    const cells = cellsOf(container)
    expect(cells.map((cell) => cell.dataset.band)).toEqual(BANDS)
    expect(dayBox(container, 2).getAttribute("fill")).toBe("var(--chart-1)")
    expect(dayBox(container, 0).getAttribute("fill")).toBe("var(--chart-5)")
  })

  it("hatches a day without a known value, a day the page left out too, never the lightest band", () => {
    const { container } = calendar()
    const unknown = cellsOf(container).filter((cell) => cell.dataset.band === "unknown")
    expect(unknown).toHaveLength(2)
    const hatch = container.querySelector('[role="group"] pattern')?.id ?? "missing"
    for (const cell of unknown) expect(cell.getAttribute("fill")).toBe(`url(#${hatch})`)
  })

  it("takes the red bands for a calendar of incident counts", () => {
    const { container } = calendar({ kind: "incident", label: "Open incidents per day" })
    const known = cellsOf(container).filter((cell) => cell.dataset.band !== "unknown")
    expect(new Set(known.map((cell) => boxOf(cell).getAttribute("fill")))).toEqual(
      new Set(["var(--chart-danger-5)", "var(--chart-danger-3)", "var(--chart-danger-1)"]),
    )
  })

  it("names each band's bounds in its legend, the top band open for a lower bound", () => {
    const { container } = calendar()
    expect(legendOf(container)).toEqual(["0–4", "5–9", `≥${NBSP}10`, "Unknown"])
  })

  it("starts its weeks on Sunday in English and on Monday in German, the rows in that order", () => {
    const sunday = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" })
    const { container } = calendar()
    const en = textsOf(container, "heat-row-axis")
    expect(en).toHaveLength(7)
    expect(en[0]).toBe(sunday.format(Date.UTC(2026, 2, 8)))
    // Tuesday the 10th, the first day, on the third row of the first week; the 25th, a Wednesday,
    // on the fourth row of the third.
    const tuesday = placeOf(container, 0)
    const wednesday = placeOf(container, 15)
    expect(wednesday.x - tuesday.x).toBeCloseTo(2 * tuesday.step, 6)
    expect(wednesday.y - tuesday.y).toBe(24)
    cleanup()
    const german = calendar({}, "de")
    const monday = new Intl.DateTimeFormat("de", { weekday: "short", timeZone: "UTC" })
    expect(textsOf(german.container, "heat-row-axis")[0]).toBe(monday.format(Date.UTC(2026, 2, 9)))
    // The 10th on the second row, the 15th, a Sunday, on the last row of the first week.
    expect(placeOf(german.container, 5).y - placeOf(german.container, 0).y).toBe(5 * 24)
  })

  it("starts its weeks as the formatters' locale does where it speaks the view's language", () => {
    setFormatLocale({ language: "en", locale: "en-GB" })
    const { container } = calendar()
    const monday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" })
    expect(textsOf(container, "heat-row-axis")[0]).toBe(monday.format(Date.UTC(2026, 2, 9)))
    const full = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" })
    const saturday = full.format(Date.UTC(2026, 2, 14))
    expect(saturday).toMatch(/^Saturday,? 14 March 2026$/)
    expect(screen.getByRole("rowheader", { name: saturday })).toBeTruthy()
  })

  it("names the months over the weeks their first day falls in", () => {
    width = 1240
    const { container } = calendar({ to: "2026-05-10", days: [] })
    const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" })
    expect(textsOf(container, "heat-month-axis")).toEqual(
      [2, 3, 4].map((m) => month.format(Date.UTC(2026, m, 1))),
    )
  })

  it("reads as a table of a row per day to a screen reader, each day in full", () => {
    calendar()
    const table = screen.getByRole("table", { name: LABEL })
    const heads = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent)
    expect(heads).toEqual(["Day", LABEL])
    const rows = within(table).getAllByRole("rowheader")
    expect(rows).toHaveLength(16)
    expect(rows[0]?.textContent).toBe("Tuesday, March 10, 2026")
    const cells = (name: string) =>
      [
        ...(screen.getByRole("rowheader", { name }).closest("tr")?.querySelectorAll("td") ?? []),
      ].map((td) => td.textContent)
    expect(cells("Saturday, March 14, 2026")).toEqual(["at least 12"])
    expect(cells("Monday, March 16, 2026")).toEqual(["count unknown"])
    expect(screen.queryByRole("rowheader", { name: "Monday, March 30, 2026" })).toBeNull()
    expect(screen.getByRole("group", { name: LABEL }).tabIndex).toBe(0)
  })

  it("says its words in German: the table's head, the days, the legend", () => {
    calendar({}, "de")
    const table = screen.getByRole("table", { name: LABEL })
    expect(within(table).getAllByRole("columnheader")[0]?.textContent).toBe("Tag")
    expect(screen.getByRole("rowheader", { name: "Samstag, 14. März 2026" })).toBeTruthy()
    expect(screen.getByText("Unbekannt")).toBeTruthy()
  })

  it("renders the legend and the table before its width is measured, the drawing's room held", () => {
    const html = renderToStaticMarkup(
      <HeatCalendar label={LABEL} days={DAYS} from={FROM} to={TO} />,
    )
    expect(html).toContain("0–4")
    expect(html).toContain("Saturday, March 14, 2026")
    expect(html).not.toContain("heat-row-axis")
    expect(html).not.toContain("heat-month-axis")
    expect(html).toMatch(/style="min-height:\d+px"><\/div>/)
  })

  it("draws nothing without a day or a bound, its table's caption still", () => {
    const { container } = calendar({ days: [], from: undefined, to: undefined })
    expect(cellsOf(container)).toHaveLength(0)
    expect(container.querySelector('[data-slot="chart-legend"]')).toBeNull()
    expect(screen.getByRole("table", { name: LABEL })).toBeTruthy()
  })

  it("throws for a date that names no day, a day given twice, a range past a year, a kind it does not draw", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const instant = [{ date: "2026-03-14T00:00:00Z", value: 1 }]
    expect(() => calendar({ days: instant })).toThrow(/its date, such as 2026-03-14/)
    const twice = [...DAYS, { date: "2026-03-11", value: 4 }]
    expect(() => calendar({ days: twice })).toThrow(/one value a day: 2026-03-11/)
    expect(() => calendar({ from: "2025-01-01" })).toThrow(/from 1 to 366 days/)
    expect(() => calendar({ from: TO, to: FROM })).toThrow(/from 1 to 366 days/)
    expect(() => calendar({ kind: "danger" as "incident" })).toThrow(/A HeatCalendar/)
    expect(() => calendar({ kind: "incident", unit: "duration" })).toThrow(/its unit is "count"/)
  })
})
