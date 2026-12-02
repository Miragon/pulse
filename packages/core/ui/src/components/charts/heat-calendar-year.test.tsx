// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { HeatCalendar } from "./HeatCalendar.js"
import { boxOf, cellsOf, dayBox, num, present, YEAR } from "./heat-calendar.test-support.js"

/**
 * A year on a HeatCalendar: 53 weeks of 2026, a leap year's 54 where it starts on a week's last
 * day, at 360 and at 1240 px. A wide plot shares its width among the weeks, a day's cell never
 * wider than tall; a narrow one gives each week 12 px and scrolls them sideways in the named
 * region, the weekdays outside it, the latest week in view first, the keys bringing the active day
 * into view and the pointer never moving the weeks, not even by a press over a place of no day
 * that focuses them. A touch that is no tap, or a mousedown no focus follows, leaves a later
 * focus its own: it brings the active day into view, the last day where none is. happy-dom lays
 * nothing out and sends no event a browser derives from another (a tap's mouse events, the focus
 * of a mousedown), so the region's scroll room is set by hand and each press sends its events in
 * a browser's order; Chromium measures and touches it in `browser-heat-calendar.test.ts`.
 */

let width = 360
/** The region's visible width, as a browser lays it out. */
let visible = 300

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => visible)
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    const drawing = this.querySelector<HTMLElement>(":scope > div")
    return Number.parseFloat(drawing?.style.width ?? "0") || visible
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 360
  visible = 300
})

const LABEL = "Orders per day"

function year(days = YEAR, locale = "en") {
  const { container } = render(
    <LocaleProvider locale={locale}>
      <HeatCalendar label={LABEL} days={days} />
    </LocaleProvider>,
  )
  const region = screen.getByRole("group", { name: LABEL })
  const drawing = region.querySelector<SVGElement>("svg")
  const columns = new Set(cellsOf(container).map((cell) => num(boxOf(cell), "x")))
  return { container, region, drawing, weeks: columns.size }
}

describe("a HeatCalendar of a year", () => {
  it("draws 2026 in 53 weeks, a leap year from a week's last day in 54", () => {
    expect(year().weeks).toBe(53)
    cleanup()
    // 2028 starts on a Saturday: the last day of a week in en, so 54 weeks; 53 in de.
    const leap = Array.from({ length: 366 }, (_, i) => ({
      date: new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10),
      value: i % 5,
    }))
    expect(year(leap).weeks).toBe(54)
    cleanup()
    expect(year(leap, "de").weeks).toBe(53)
  })

  it("at 360 px gives each week 12 px and scrolls them in its named region, the weekdays beside it", () => {
    const { container, region, drawing } = year()
    expect(num(present(drawing, "drawing"), "width")).toBe(2 * 2 + 53 * 12)
    expect(region.className).toContain("overflow-x-auto")
    // The weekdays stand in their own drawing outside the region, so they stay while it scrolls.
    const gutter = container.querySelector('[data-slot="heat-row-axis"]')?.closest("svg")
    expect(gutter && region.contains(gutter)).toBe(false)
    expect(num(present(gutter, "gutter"), "width")).toBeLessThan(80)
    for (const cell of cellsOf(container)) expect(num(boxOf(cell), "width")).toBe(9)
    // The months keep their place over the weeks: every month of the year is named.
    expect(container.querySelectorAll('[data-slot="heat-month-axis"] text')).toHaveLength(12)
  })

  it("at 1240 px shares the width among the weeks, the drawing inside the region", () => {
    width = 1240
    const { container, drawing } = year()
    const gutter = container.querySelector('[data-slot="heat-row-axis"]')?.closest("svg")
    const room = 1240 - num(present(gutter, "gutter"), "width")
    expect(num(present(drawing, "drawing"), "width")).toBeLessThanOrEqual(room)
    expect(num(present(drawing, "drawing"), "width")).toBeGreaterThan(room - 53)
    const box = dayBox(container, 0)
    expect(num(box, "width")).toBeGreaterThan(19)
    expect(num(box, "width")).toBeLessThanOrEqual(num(box, "height"))
  })

  it("shows the latest week first, and the keys bring the active day into view", () => {
    const { container, region } = year()
    expect(region.scrollLeft).toBe(2 * 2 + 53 * 12)
    fireEvent.focus(region)
    fireEvent.keyDown(region, { key: "Home", ctrlKey: true })
    const first = dayBox(container, 0)
    expect(region.scrollLeft).toBeLessThanOrEqual(num(first, "x"))
    fireEvent.keyDown(region, { key: "End", ctrlKey: true })
    const last = dayBox(container, -1)
    expect(region.scrollLeft + visible).toBeGreaterThanOrEqual(num(last, "x") + num(last, "width"))
  })

  it("brings a day of the same week into view once the weeks were scrolled away by hand", () => {
    const { container, region } = year()
    fireEvent.focus(region)
    // A trackpad scrolls the focused weeks back to January, where they stay until a key reaches
    // Dec 30, then Dec 31, in the week the focus brought into view.
    for (const [i, key] of ["ArrowUp", "ArrowDown"].entries()) {
      const by = 8 * (i + 1)
      region.scrollLeft = by
      fireEvent.scroll(region)
      const scrolled = region.scrollLeft
      fireEvent.keyDown(region, { key })
      const day = dayBox(container, key === "ArrowUp" ? -2 : -1)
      const shown = region.scrollLeft + visible >= num(day, "x") + num(day, "width")
      expect([key, scrolled, shown]).toEqual([key, by, true])
    }
  })

  it("never moves the weeks under the pointer, and hides the tooltip of a day scrolled away", () => {
    const { container, region } = year()
    region.scrollLeft = 100
    fireEvent.scroll(region)
    const cell = dayBox(container, 200)
    // The pointer at the day's place in the region, its drawing scrolled 100 px to the left.
    const x = num(cell, "x") - 100 + 2
    fireEvent.pointerMove(region, { clientX: x, clientY: num(cell, "y") + 2 })
    expect(region.scrollLeft).toBe(100)
    const tooltip = () => container.querySelector('[data-slot="chart-tooltip"]')
    expect(tooltip()?.textContent).toContain("2026")
    region.scrollLeft = 0
    fireEvent.scroll(region)
    expect(tooltip()).toBeNull()
  })
})

/** A point of the weeks' region, as a pointer event gives it. */
type At = { clientX: number; clientY: number }

/** A mouse's press as a browser sends it: its focus comes with its mousedown, before it lifts. */
function click(region: HTMLElement, at: At, focus: boolean) {
  fireEvent.pointerDown(region, { ...at, pointerType: "mouse" })
  fireEvent.mouseDown(region, at)
  if (focus) fireEvent.focus(region)
  fireEvent.pointerUp(region, { ...at, pointerType: "mouse" })
  fireEvent.mouseUp(region, at)
  fireEvent.click(region, at)
}

/** A tap as a browser sends it: the pointer's events, then the mouse's, whose mousedown focuses. */
function tap(region: HTMLElement, at: At, focus: boolean) {
  fireEvent.pointerDown(region, { ...at, pointerType: "touch" })
  fireEvent.pointerUp(region, { ...at, pointerType: "touch" })
  fireEvent.mouseDown(region, at)
  if (focus) fireEvent.focus(region)
  fireEvent.mouseUp(region, at)
  fireEvent.click(region, at)
}

/** The browser's next task: what a press leaves behind is gone by then. */
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * The narrow year with its weeks scrolled to `scroll` (January by default), the place of a day
 * by its index (Sunday, December 28, 2025, a place of no day, at -4: four rows above Thursday,
 * January 1, in the same week), whether a day lies in the weeks' view, and the tooltip's text
 * once the weeks report their scroll (happy-dom fires no scroll event for a script's scroll; a
 * browser does).
 */
function narrow(scroll = 0) {
  const { container, region } = year()
  const toScroll = (left: number) => {
    region.scrollLeft = left
    fireEvent.scroll(region)
  }
  toScroll(scroll)
  const first = dayBox(container, 0)
  const step = num(dayBox(container, 1), "y") - num(first, "y")
  const placeOf = (index: number): At => {
    const box = index < 0 ? first : dayBox(container, index)
    const rows = index < 0 ? index * step : 0
    return { clientX: num(box, "x") - scroll + 2, clientY: num(box, "y") + rows + 2 }
  }
  const inView = (index: number) => {
    const day = dayBox(container, index)
    const x = num(day, "x")
    return region.scrollLeft <= x && region.scrollLeft + visible >= x + num(day, "width")
  }
  const shown = () => {
    fireEvent.scroll(region)
    return container.querySelector('[data-slot="chart-tooltip"]')?.textContent ?? null
  }
  return { region, toStart: () => toScroll(0), placeOf, inView, shown }
}

/** Saturday, November 21, 2026, a day in the last weeks of the narrow year. */
const NOV_21 = 324

describe("a press on a HeatCalendar's scrolling weeks", () => {
  it.each([
    ["mouse", click],
    ["tap", tap],
  ])(
    "a %s at a place of no day moves no week and shows none; the first key brings the last day",
    (_, press) => {
      const { region, placeOf, inView, shown } = narrow()
      press(region, placeOf(-4), true)
      expect([region.scrollLeft, shown()]).toEqual([0, null])
      fireEvent.keyDown(region, { key: "ArrowUp" })
      expect([inView(-1), shown()]).toEqual([true, expect.stringContaining("December 31, 2026")])
    },
  )

  it("a tap on a day shows it and moves no week, also on the focused weeks", () => {
    const { region, placeOf, shown } = narrow()
    tap(region, placeOf(0), true)
    expect([region.scrollLeft, shown()]).toEqual([0, expect.stringContaining("January 1, 2026")])
    tap(region, placeOf(1), false)
    expect([region.scrollLeft, shown()]).toEqual([0, expect.stringContaining("January 2, 2026")])
  })

  it("leaves a later focus its own where no press focused: the last day comes into view", async () => {
    const { region, toStart, placeOf, inView, shown } = narrow()
    const empty = placeOf(-4)
    const focus = (what: string) => {
      fireEvent.focus(region)
      const seen = [what, inView(-1), shown()]
      fireEvent.blur(region)
      toStart()
      return seen
    }
    const last = (what: string): unknown[] => [
      what,
      true,
      expect.stringContaining("December 31, 2026"),
    ]
    // A touch that is no tap, or a tap whose mouse events a page cancels, sends no mousedown.
    fireEvent.pointerDown(region, { ...empty, pointerType: "touch" })
    fireEvent.pointerUp(region, { ...empty, pointerType: "touch" })
    expect(focus("no tap")).toEqual(last("no tap"))
    // A swipe the browser takes for its own scroll cancels the pointer.
    fireEvent.pointerDown(region, { ...empty, pointerType: "touch" })
    fireEvent.pointerCancel(region, { pointerType: "touch" })
    expect(focus("swipe")).toEqual(last("swipe"))
    // A mousedown whose focus a page prevents, lifted outside the weeks: its press ends with its task.
    fireEvent.pointerDown(region, { ...empty, pointerType: "mouse" })
    fireEvent.mouseDown(region, empty)
    await nextTask()
    expect(focus("no focus")).toEqual(last("no focus"))
    // A tap on the focused weeks gives no focus: leaving them and coming back is the keys' focus.
    fireEvent.focus(region)
    tap(region, empty, false)
    fireEvent.blur(region)
    toStart()
    await nextTask()
    expect(focus("tap on focus")).toEqual(last("tap on focus"))
  })

  it("brings the day a touch kept into view with a later focus no press gave", () => {
    for (const end of ["pointerCancel", "pointerUp"] as const) {
      // A swipe from November 21 at the end of the weeks keeps the day it started on.
      const { region, toStart, placeOf, inView, shown } = narrow(340)
      const day = placeOf(NOV_21)
      fireEvent.pointerDown(region, { ...day, pointerType: "touch" })
      fireEvent[end](region, { ...day, pointerType: "touch" })
      toStart()
      fireEvent.focus(region)
      expect([end, inView(NOV_21), shown()]).toEqual([
        end,
        true,
        expect.stringContaining("November 21, 2026"),
      ])
      cleanup()
    }
  })
})
