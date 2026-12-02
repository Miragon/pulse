// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { LocaleProvider } from "../../locale/locale-provider.js"
import type { ChartPoint } from "../../format/chart-types.js"
import { HeatGrid, type HeatGridProps } from "./HeatGrid.js"
import { boxOf, cellsOf, COLUMNS, ROWS } from "./heat-grid.test-support.js"

/**
 * A HeatGrid at a measured width: what it draws, in which band, what its legend and its table
 * say. happy-dom lays nothing out, so each test sets the width the container measures; the paint
 * in each mode is `browser-heat-grid.test.ts`'s, the keys and the tooltip
 * `heat-grid-keys.test.tsx`'s.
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
  width = 720
})

const LABEL = "Started per day and time"
/** The no-break space the kit writes after `≥`. */
const NBSP = " "

const grid = (props: Partial<HeatGridProps> = {}) =>
  render(<HeatGrid label={LABEL} categoryLabel="Day" columns={COLUMNS} rows={ROWS} {...props} />)

const fillOf = (cell: SVGElement) => boxOf(cell).getAttribute("fill") ?? ""
const legendOf = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="chart-legend"] li')].map((li) => li.textContent)

describe("HeatGrid", () => {
  it.each([360, 720, 1240])("draws inside a %i px container, never wider", (w) => {
    width = w
    const { container } = grid()
    const svg = container.querySelector('[role="group"] > svg')
    expect(svg?.getAttribute("width")).toBe(String(w))
    const rights = cellsOf(container).map((cell) => {
      const box = boxOf(cell)
      return Number(box.getAttribute("x")) + Number(box.getAttribute("width"))
    })
    expect(rights).toHaveLength(12)
    expect(Math.max(...rights)).toBeLessThanOrEqual(w)
    // The last column is always named under the grid, every row beside it.
    const axis = [...container.querySelectorAll('[data-slot="chart-point-axis"] text')]
    expect(axis.at(-1)?.textContent).toBe("18:00")
    const rows = [...container.querySelectorAll('[data-slot="heat-row-axis"] text')]
    expect(rows.map((text) => text.textContent)).toEqual(["Mon", "Tue", "Wed"])
  })

  it("draws a cell per value in its band's step of the blue ramp, the highest on the strongest", () => {
    const { container } = grid()
    expect(cellsOf(container).map((cell) => cell.dataset.band)).toEqual([
      ...["5", "5", "1", "3"],
      ...["unknown", "1", "3", "unknown"],
      ...["5", "3", "1", "5"],
    ])
    expect(cellsOf(container).slice(0, 4).map(fillOf)).toEqual([
      "var(--chart-5)",
      "var(--chart-5)",
      "var(--chart-1)",
      "var(--chart-3)",
    ])
  })

  it("hatches an unknown value, a missing key too, never the lightest band", () => {
    const { container } = grid()
    const unknown = cellsOf(container).filter((cell) => cell.dataset.band === "unknown")
    expect(unknown).toHaveLength(2)
    const hatch = container.querySelector('[role="group"] pattern')?.id ?? "missing"
    for (const cell of unknown) expect(fillOf(cell)).toBe(`url(#${hatch})`)
    expect(document.querySelectorAll(`[id="${hatch}"]`)).toHaveLength(1)
  })

  it("takes the red bands for a grid of incident counts, never the blue ramp", () => {
    const { container } = grid({ kind: "incident", label: "Open incidents per day and time" })
    const known = cellsOf(container).filter((cell) => cell.dataset.band !== "unknown")
    expect(new Set(known.map(fillOf))).toEqual(
      new Set(["var(--chart-danger-5)", "var(--chart-danger-3)", "var(--chart-danger-1)"]),
    )
  })

  it("names each band's bounds in its legend, the lowest first, and the hatch for an unknown cell", () => {
    const { container } = grid({ rows: ROWS.filter((row) => row.key !== "tue") })
    expect(legendOf(container)).toEqual(["0–4", "5–9", "10–12"])
    cleanup()
    const lower = grid()
    // A lower bound may lie past every other value: the top band names no end.
    expect(legendOf(lower.container)).toEqual(["0–4", "5–9", `≥${NBSP}10`, "Unknown"])
    const legend = lower.container.querySelector('[data-slot="chart-legend"]')
    expect(legend?.getAttribute("aria-hidden")).toBe("true")
  })

  it("says the legend's words in German", () => {
    const { container } = render(
      <LocaleProvider locale="de">
        <HeatGrid label="Gestartet je Zeit" categoryLabel="Tag" columns={COLUMNS} rows={ROWS} />
      </LocaleProvider>,
    )
    expect(legendOf(container).at(-1)).toBe("Unbekannt")
  })

  it("reads as a table to a screen reader, each value in words", () => {
    grid()
    const table = screen.getByRole("table", { name: LABEL })
    const heads = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent)
    expect(heads).toEqual([
      "Day",
      "0:00 to 6:00",
      "6:00 to 12:00",
      "12:00 to 18:00",
      "18:00 to 24:00",
    ])
    const tuesday = within(table).getByRole("rowheader", { name: "Tuesday" }).closest("tr")
    expect([...(tuesday?.querySelectorAll("td") ?? [])].map((td) => td.textContent)).toEqual([
      "count unknown",
      "at least 12",
      "9",
      "count unknown",
    ])
    expect(screen.getByRole("group", { name: LABEL }).tabIndex).toBe(0)
  })

  it("marks each band for forced colours by a fill from the cell's foot, none for the lowest", () => {
    const { container } = grid()
    const shares = cellsOf(container)
      .filter((cell) => cell.dataset.band !== "unknown")
      .map((cell) => {
        const [box, mark] = [...cell.querySelectorAll("rect")]
        expect(box?.getAttribute("class")).toContain("forced-colors:fill-[Canvas]")
        if (!mark) return [cell.dataset.band, 0] as const
        expect(mark.getAttribute("fill")).toBe("none")
        expect(mark.getAttribute("class")).toBe("forced-colors:fill-[CanvasText]")
        const share = Number(mark.getAttribute("height")) / Number(box?.getAttribute("height"))
        return [cell.dataset.band, share] as const
      })
    expect(new Map(shares)).toEqual(
      new Map([
        ["5", 0],
        ["3", 0.5],
        ["1", 1],
      ]),
    )
  })

  it("cuts a long row label to its gutter on a narrow grid, the table naming it whole", () => {
    width = 360
    const long = "Order fulfilment across every warehouse in the region"
    const row = { ...ROWS[0], label: long, description: long } as ChartPoint
    const { container } = grid({ rows: [row] })
    const label = container.querySelector('[data-slot="heat-row-axis"] text')?.textContent ?? ""
    expect(label.endsWith("…")).toBe(true)
    expect(label.length).toBeLessThan(long.length)
    expect(screen.getByRole("rowheader", { name: long })).toBeTruthy()
  })

  it("renders the legend and the table before its width is measured, the drawing's room held", () => {
    const html = renderToStaticMarkup(
      <HeatGrid label={LABEL} categoryLabel="Day" columns={COLUMNS} rows={ROWS} />,
    )
    expect(html).toContain("0–4")
    expect(html).toContain("Monday")
    expect(html).not.toContain("<svg width")
    expect(html).toMatch(/style="height:\d+px"/)
  })

  it("throws for a kind it does not draw, and for incidents in another unit", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect(() => grid({ kind: "alarm" as "incident" })).toThrow(/red is for open incidents only/)
    expect(() => grid({ kind: "incident", unit: "percent" })).toThrow(/its unit is "count"/)
  })
})
