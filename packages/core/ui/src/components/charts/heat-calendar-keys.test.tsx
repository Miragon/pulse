// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { HeatCalendar } from "./HeatCalendar.js"
import { boxOf, cellsOf, dayBox, DAYS, FROM, num, TO } from "./heat-calendar.test-support.js"

/**
 * How a reader reaches a HeatCalendar's exact figures: the weeks are one tab stop, focus arrives
 * on the last day, the arrow keys move a day up and down and a week left and right, Home and End
 * to the row's first and last day (with Ctrl or Cmd the calendar's), a key that would leave the
 * range stays; the pointer shows the day under it and nothing over a place before or after the
 * range; the tooltip names the day in full and its value as the table does, the day ringed.
 */

const WIDTH = 720

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        width: WIDTH,
        height: 0,
        left: 0,
        top: 0,
        right: WIDTH,
        bottom: 0,
        x: 0,
        y: 0,
      }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const LABEL = "Orders per day"
/** The no-break space the kit writes after `≥`. */
const NBSP = " "

function calendar() {
  const { container } = render(<HeatCalendar label={LABEL} days={DAYS} from={FROM} to={TO} />)
  const plot = screen.getByRole("group", { name: LABEL })
  const tooltip = () => container.querySelector<HTMLElement>('[data-slot="chart-tooltip"]')
  /** The tooltip's words: the day in full, then its value after the band's key. */
  const shown = () => [...(tooltip()?.querySelectorAll("p") ?? [])].map((p) => p.textContent)
  /** Which day the ring surrounds, as its index from the first day. */
  const ringed = () => {
    const ring = container.querySelector('[data-slot="heat-active"]')
    if (!ring) return null
    return cellsOf(container).findIndex((cell) => {
      const box = boxOf(cell)
      return num(box, "x") - 1.5 === num(ring, "x") && num(box, "y") - 1.5 === num(ring, "y")
    })
  }
  const press = (key: string, options: { ctrlKey?: boolean; metaKey?: boolean } = {}) =>
    fireEvent.keyDown(plot, { key, ...options })
  return { container, plot, tooltip, shown, ringed, press }
}

describe("HeatCalendar's keys and tooltip", () => {
  it("starts on the last day, and moves a day up and down, a week left and right", () => {
    const { plot, shown, ringed, press } = calendar()
    fireEvent.focus(plot)
    expect(ringed()).toBe(15)
    expect(shown()).toEqual(["Wednesday, March 25, 2026", "9"])
    press("ArrowUp")
    expect(ringed()).toBe(14)
    press("ArrowLeft")
    expect(ringed()).toBe(7)
    press("ArrowLeft")
    expect(ringed()).toBe(0)
    expect(shown()).toEqual(["Tuesday, March 10, 2026", "0"])
    press("ArrowDown")
    press("ArrowDown")
    press("ArrowDown")
    press("ArrowDown")
    expect(shown()).toEqual(["Saturday, March 14, 2026", `≥${NBSP}12`])
    press("ArrowDown")
    press("ArrowDown")
    // Down from a week's last day goes on to the next week's first.
    expect(shown()).toEqual(["Monday, March 16, 2026", "—"])
  })

  it("keeps the keys inside the range: a key that would leave it stays", () => {
    const { plot, ringed, press } = calendar()
    fireEvent.focus(plot)
    press("ArrowDown")
    press("ArrowRight")
    expect(ringed()).toBe(15)
    press("ArrowLeft")
    press("ArrowLeft")
    press("ArrowLeft")
    expect(ringed()).toBe(1)
    press("ArrowUp")
    press("ArrowUp")
    expect(ringed()).toBe(0)
  })

  it("goes to the row's first and last day on Home and End, the calendar's with Ctrl or Cmd", () => {
    const { plot, ringed, press } = calendar()
    fireEvent.focus(plot)
    press("ArrowUp")
    // Tuesday the 24th: Home to Tuesday the 10th, End back to the 24th.
    press("Home")
    expect(ringed()).toBe(0)
    press("End")
    expect(ringed()).toBe(14)
    press("Home", { ctrlKey: true })
    expect(ringed()).toBe(0)
    press("End", { metaKey: true })
    expect(ringed()).toBe(15)
  })

  it("closes on Escape and on blur, and starts again on the last day with the next key", () => {
    const { plot, tooltip, ringed, press } = calendar()
    fireEvent.focus(plot)
    press("Home", { ctrlKey: true })
    press("Escape")
    expect(tooltip()).toBeNull()
    expect(ringed()).toBeNull()
    press("ArrowLeft")
    expect(ringed()).toBe(15)
    expect(fireEvent.keyDown(plot, { key: "ArrowUp" })).toBe(false)
    expect(fireEvent.keyDown(plot, { key: "PageDown" })).toBe(true)
    fireEvent.blur(plot)
    expect(tooltip()).toBeNull()
  })

  it("shows the day under the pointer, and nothing over a place before the range", () => {
    const { container, plot, shown, ringed, tooltip } = calendar()
    const cell = dayBox(container, 4)
    const x = num(cell, "x") + 2
    const y = num(cell, "y") + 2
    fireEvent.pointerMove(plot, { clientX: x, clientY: y })
    expect(ringed()).toBe(4)
    expect(shown()).toEqual(["Saturday, March 14, 2026", `≥${NBSP}12`])
    // Sunday the 8th, the first week's first row, lies before the range: no day, no tooltip.
    const first = dayBox(container, 0)
    fireEvent.pointerMove(plot, { clientX: num(first, "x") + 2, clientY: num(first, "y") - 46 })
    expect(tooltip()).toBeNull()
    expect(ringed()).toBeNull()
  })

  it("keys the tooltip's value with its band and stands beside the day, under it high, over it low", () => {
    const { plot, tooltip, press } = calendar()
    const band = () =>
      tooltip()?.querySelector('[data-slot="heat-cell"]')?.getAttribute("data-band")
    fireEvent.focus(plot)
    expect(band()).toBe("3")
    expect(tooltip()?.style.top).not.toBe("")
    press("Home", { ctrlKey: true })
    press("ArrowDown")
    press("ArrowDown")
    press("ArrowDown")
    // Friday the 13th, low in its week: over the day.
    expect(band()).toBe("3")
    expect(tooltip()?.style.bottom).not.toBe("")
    press("ArrowDown")
    press("ArrowDown")
    expect(band()).toBe("unknown")
    expect(tooltip()?.getAttribute("aria-hidden")).toBe("true")
  })

  it("does nothing without a day: no tooltip on focus, a key or the pointer", () => {
    render(<HeatCalendar label="Empty" days={[]} />)
    const plot = screen.getByRole("group", { name: "Empty" })
    fireEvent.focus(plot)
    fireEvent.keyDown(plot, { key: "ArrowLeft" })
    fireEvent.pointerMove(plot, { clientX: 100, clientY: 40 })
    expect(document.querySelector('[data-slot="chart-tooltip"]')).toBeNull()
  })
})
