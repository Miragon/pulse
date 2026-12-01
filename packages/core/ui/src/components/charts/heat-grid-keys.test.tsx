// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { HeatGrid } from "./HeatGrid.js"
import { boxOf, cellsOf, COLUMNS, ROWS } from "./heat-grid.test-support.js"

/**
 * How a reader reaches a HeatGrid's exact figures: the grid is one tab stop, the keys move over
 * its cells (the arrow keys, Home and End in a row, with Ctrl or Cmd to the grid's first and last
 * cell), the pointer shows the cell under it, and the tooltip names the cell's row, its value as
 * the table shows it and its column, the cell ringed on the grid.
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

const LABEL = "Started per day and time"
/** The no-break space the kit writes after `≥`. */
const NBSP = " "

function grid(rows = ROWS) {
  const { container } = render(
    <HeatGrid label={LABEL} categoryLabel="Day" columns={COLUMNS} rows={rows} />,
  )
  const plot = screen.getByRole("group", { name: LABEL })
  const tooltip = () => container.querySelector<HTMLElement>('[data-slot="chart-tooltip"]')
  /** The tooltip's words: the row, then the value and the column after the band's key. */
  const shown = () => {
    const words = [...(tooltip()?.querySelectorAll("span") ?? [])].map((n) => n.textContent)
    return [tooltip()?.querySelector("p")?.textContent, ...words]
  }
  /** Which cell the ring surrounds, as its index in reading order. */
  const ringed = () => {
    const ring = container.querySelector('[data-slot="heat-active"]')
    if (!ring) return null
    const x = Number(ring.getAttribute("x")) + 1
    const y = Number(ring.getAttribute("y")) + 1
    return cellsOf(container).findIndex((cell) => {
      const box = boxOf(cell)
      return Number(box.getAttribute("x")) - 0.5 === x && Number(box.getAttribute("y")) - 0.5 === y
    })
  }
  const press = (key: string, options: { ctrlKey?: boolean; metaKey?: boolean } = {}) =>
    fireEvent.keyDown(plot, { key, ...options })
  return { container, plot, tooltip, shown, ringed, press }
}

describe("HeatGrid's tooltip", () => {
  it("shows the first cell when focus arrives, and the cell the keys move to", () => {
    const { plot, shown, ringed, press } = grid()
    fireEvent.focus(plot)
    expect(shown()).toEqual(["Monday", "0", "0:00 to 6:00"])
    expect(ringed()).toBe(0)
    press("ArrowRight")
    expect(shown()[0]).toBe("Monday")
    expect(shown()[1]).toBe("3")
    press("ArrowDown")
    expect(shown().slice(1)).toEqual([`≥${NBSP}12`, "6:00 to 12:00"])
    expect(ringed()).toBe(5)
    press("End")
    expect(shown().slice(1)).toEqual(["—", "18:00 to 24:00"])
    press("Home")
    expect(shown()[0]).toBe("Tuesday")
    expect(shown()[1]).toBe("—")
    press("End", { ctrlKey: true })
    expect(shown().slice(1)).toEqual(["4", "18:00 to 24:00"])
    expect(ringed()).toBe(11)
    press("Home", { metaKey: true })
    expect(ringed()).toBe(0)
  })

  it("keeps the keys inside the grid, and lets Escape close it until the next key", () => {
    const { plot, tooltip, ringed, press } = grid()
    fireEvent.focus(plot)
    press("ArrowLeft")
    press("ArrowUp")
    expect(ringed()).toBe(0)
    for (let i = 0; i < 9; i += 1) press("ArrowDown")
    expect(ringed()).toBe(8)
    press("Escape")
    expect(tooltip()).toBeNull()
    expect(ringed()).toBeNull()
    press("ArrowDown")
    expect(ringed()).toBe(0)
    press("Tab")
    expect(ringed()).toBe(0)
    fireEvent.blur(plot)
    expect(tooltip()).toBeNull()
  })

  it("takes the arrow keys from the page while it moves, and leaves it every other key", () => {
    const { plot } = grid()
    fireEvent.focus(plot)
    expect(fireEvent.keyDown(plot, { key: "ArrowDown" })).toBe(false)
    expect(fireEvent.keyDown(plot, { key: "PageDown" })).toBe(true)
  })

  it("shows the cell under the pointer, and closes when a mouse leaves", () => {
    const { plot, shown, ringed, tooltip } = grid()
    const cell = boxOf(cellsOf(document.body)[6])
    const x = Number(cell.getAttribute("x")) + 2
    const y = Number(cell.getAttribute("y")) + 2
    fireEvent.pointerMove(plot, { clientX: x, clientY: y })
    expect(ringed()).toBe(6)
    expect(shown().slice(1)).toEqual(["9", "12:00 to 18:00"])
    fireEvent.pointerLeave(plot, { pointerType: "touch" })
    expect(ringed()).toBe(6)
    fireEvent.pointerLeave(plot, { pointerType: "mouse" })
    expect(tooltip()).toBeNull()
    // Past the grid's edge, the nearest cell.
    fireEvent.pointerDown(plot, { clientX: WIDTH + 40, clientY: 900 })
    expect(ringed()).toBe(11)
  })

  it("stands beside the cell on the side with more room, under it high in the grid, over it low", () => {
    const { plot, tooltip, press } = grid()
    fireEvent.focus(plot)
    expect(tooltip()?.style.left).not.toBe("")
    expect(tooltip()?.style.top).not.toBe("")
    press("End", { ctrlKey: true })
    expect(tooltip()?.style.right).not.toBe("")
    expect(tooltip()?.style.bottom).not.toBe("")
    expect(tooltip()?.getAttribute("aria-hidden")).toBe("true")
  })

  it("keys the tooltip's value with its band, an unknown one with the hatch", () => {
    const { plot, tooltip, press } = grid()
    const band = () =>
      tooltip()?.querySelector('[data-slot="heat-cell"]')?.getAttribute("data-band")
    fireEvent.focus(plot)
    press("ArrowRight")
    press("ArrowRight")
    expect(band()).toBe("1")
    press("Home")
    press("ArrowDown")
    expect(band()).toBe("unknown")
  })

  it("does nothing on a grid without rows: no legend, no tooltip, the table's caption still", () => {
    const { container, plot, tooltip, press } = grid([])
    fireEvent.focus(plot)
    press("ArrowDown")
    fireEvent.pointerMove(plot, { clientX: 100, clientY: 10 })
    expect(tooltip()).toBeNull()
    expect(container.querySelector('[data-slot="chart-legend"]')).toBeNull()
    expect(screen.getByRole("table", { name: LABEL })).toBeTruthy()
  })
})
