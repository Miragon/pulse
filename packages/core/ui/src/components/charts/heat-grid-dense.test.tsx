// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { ChartPoint, HeatGridColumn } from "../../format/chart-types.js"
import { HeatGrid } from "./HeatGrid.js"
import { boxOf, cellsOf } from "./heat-grid.test-support.js"

/**
 * A HeatGrid at its limits: a year of days in a phone's width, where a cell is under a pixel wide
 * and an edge of its own would leave nothing of it, a grid of percentages whose bands step by
 * less than a tenth of a percent, and one of durations past a second, which the kit writes in
 * whole seconds, whose figures must read as apart as its bands.
 */

let width = 360

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 360
})

const DAYS: HeatGridColumn[] = Array.from({ length: 365 }, (_, i) => ({
  key: `d${String(i)}`,
  label: String(i + 1),
}))
const YEAR: ChartPoint[] = [
  {
    key: "orders",
    label: "Orders",
    values: Object.fromEntries(DAYS.map((day, i) => [day.key, i === 3 ? null : i % 13])),
  },
  { key: "refunds", label: "Refunds", values: { d0: 4, d1: 0, d200: 9 } },
]

const num = (el: Element, name: string) => Number(el.getAttribute(name))

describe("a HeatGrid of more columns than its width has pixels", () => {
  it("draws every cell, edge to edge, never an empty plot", () => {
    const { container } = render(
      <HeatGrid label="Orders per day" categoryLabel="Kind" columns={DAYS} rows={YEAR} />,
    )
    const boxes = cellsOf(container).map(boxOf)
    expect(boxes).toHaveLength(2 * 365)
    const orders = boxes.slice(0, 365)
    for (const box of orders) expect(num(box, "width")).toBeGreaterThan(0.5)
    // Each cell starts where the one before it ends, so the row is a strip of its bands.
    for (const [i, box] of orders.slice(1).entries()) {
      const before = orders[i] ?? box
      expect(num(box, "x")).toBeCloseTo(num(before, "x") + num(before, "width"), 6)
    }
    const right = num(orders.at(-1) ?? orders[0] ?? container, "x")
    expect(right).toBeLessThanOrEqual(360)
  })

  it("leaves a dense cell no edge of its own, and frames each row with the hairline instead", () => {
    const { container } = render(
      <HeatGrid label="Orders per day" categoryLabel="Kind" columns={DAYS} rows={YEAR} />,
    )
    const cells = cellsOf(container)
    const known = cells.find((cell) => cell.dataset.band !== "unknown")
    const unknown = cells.find((cell) => cell.dataset.band === "unknown")
    expect(known && boxOf(known).getAttribute("class")).toBe("forced-colors:fill-[Canvas]")
    expect(unknown?.getAttribute("class")).toBeNull()
    expect(unknown?.getAttribute("fill")).toMatch(/^url\(#/)
    const frames = [...container.querySelectorAll('[data-slot="heat-row-frame"]')]
    expect(frames).toHaveLength(2)
    for (const frame of frames) {
      expect(frame.getAttribute("fill")).toBe("none")
      expect(frame.getAttribute("class")).toBe(
        "stroke-border stroke-1 forced-colors:stroke-[CanvasText]",
      )
      expect(num(frame, "x") + num(frame, "width")).toBeLessThanOrEqual(360)
    }
  })

  it("keeps each cell's own edge and no frame where a cell has the room", () => {
    width = 1240
    const { container } = render(
      <HeatGrid
        label="Orders per day"
        categoryLabel="Kind"
        columns={DAYS.slice(0, 30)}
        rows={YEAR}
      />,
    )
    const known = cellsOf(container).find((cell) => cell.dataset.band !== "unknown")
    expect(known && boxOf(known).getAttribute("class")).toContain("stroke-border")
    expect(container.querySelector('[data-slot="heat-row-frame"]')).toBeNull()
  })
})

describe("a HeatGrid of percentages in fine bands", () => {
  const COLUMNS: HeatGridColumn[] = ["a", "b", "c", "d", "e"].map((key) => ({ key, label: key }))
  const ROWS: ChartPoint[] = [
    {
      key: "rate",
      label: "Rate",
      description: "Error rate",
      values: { a: 0, b: 0.04, c: 0.12, d: 0.19, e: 0.25 },
    },
  ]

  it("writes each figure in the digits of its bands, in the tooltip and the table", () => {
    width = 720
    render(
      <HeatGrid
        label="Error rate"
        categoryLabel="Kind"
        columns={COLUMNS}
        rows={ROWS}
        unit="percent"
      />,
    )
    const table = screen.getByRole("table", { name: "Error rate" })
    const cells = within(table)
      .getAllByRole("cell")
      .map((td) => td.textContent)
    expect(cells).toEqual(["0%", "0.04%", "0.12%", "0.19%", "0.25%"])
    const plot = screen.getByRole("group", { name: "Error rate" })
    fireEvent.focus(plot)
    fireEvent.keyDown(plot, { key: "End" })
    const tooltip = document.querySelector('[data-slot="chart-tooltip"]')
    expect(tooltip?.textContent).toContain("0.25%")
    expect(tooltip?.textContent).not.toContain("0.3%")
  })
})

describe("a HeatGrid of durations past a second", () => {
  const COLUMNS: HeatGridColumn[] = ["a", "b", "c", "d", "e"].map((key) => ({ key, label: key }))
  const ROWS: ChartPoint[] = [
    {
      key: "median",
      label: "Median",
      description: "Median job duration",
      values: { a: 0, b: 700, c: 1200, d: 1700, e: 2000 },
    },
  ]

  it("never shows one figure in two bands, in the legend, the table or the tooltip", () => {
    width = 720
    const { container } = render(
      <HeatGrid
        label="Job duration"
        categoryLabel="Kind"
        columns={COLUMNS}
        rows={ROWS}
        unit="duration"
      />,
    )
    const legend = [...container.querySelectorAll('[data-slot="chart-legend"] li')]
    expect(legend.map((li) => li.textContent)).toEqual(["0–<\u00a01s", "1s–2s"])
    const table = screen.getByRole("table", { name: "Job duration" })
    const figures = within(table)
      .getAllByRole("cell")
      .map((td) => td.textContent)
    expect(figures).toEqual(["0ms", "700ms", "1s", "1s", "2s"])
    const bands = cellsOf(container).map((cell) => cell.dataset.band)
    expect(bands).toEqual(["5", "5", "1", "1", "1"])
    // One band per figure: 1,200 ms and 1,700 ms both read 1s, so they share their band.
    const bandsOf = new Map<string | null, Set<string | undefined>>()
    for (const [i, figure] of figures.entries()) {
      bandsOf.set(figure, new Set([...(bandsOf.get(figure) ?? []), bands[i]]))
    }
    for (const set of bandsOf.values()) expect(set.size).toBe(1)
    // The tooltip of each cell the keys reach reads as the table does.
    const plot = screen.getByRole("group", { name: "Job duration" })
    fireEvent.focus(plot)
    const tips = figures.map((_, i) => {
      if (i > 0) fireEvent.keyDown(plot, { key: "ArrowRight" })
      return document.querySelector('[data-slot="chart-tooltip"] .tabular-nums')?.textContent
    })
    expect(tips).toEqual(figures)
  })
})
