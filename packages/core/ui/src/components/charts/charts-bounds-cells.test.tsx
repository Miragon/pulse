// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { HeatCalendar } from "./HeatCalendar.js"
import { HeatGrid } from "./HeatGrid.js"
import { MeterRows } from "./MeterRows.js"
import { Sparkline } from "./Sparkline.js"
import { PLOT_ARROW, SMALL_ARROW } from "./bound-marks.js"
import { BOUND_CUT_FILL, BOUND_FILL, BOUND_MARK, BOUND_ON_MARK } from "./chart-series.js"
import type { Count } from "../../format/index.js"
import type { ChartPoint } from "../../format/chart-types.js"
import { YEAR } from "./heat-calendar.test-support.js"

/**
 * A lower bound on the small charts: a sparkline's small arrow up from its point, inside its box,
 * which keeps room for it only where the arrow needs it, over its point in a line too short for
 * that; an arrow in the middle of a heat grid's or a calendar's cell where the cell has the room,
 * cut out of a strong band in the surface (where its mark under forced colours covers its head),
 * none in its legend's keys or in a cell too narrow to show its band beside one; and none on a
 * meter row, whose figure on screen says "≥". The paint in each mode is
 * `browser-chart-bounds.test.ts`'s; happy-dom lays nothing out, so each test sets the width the
 * container measures.
 */

let width = 112
/** The no-break space the kit writes after `≥`. */
const NBSP = " "

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 112
})

/** Every number of a path, in pairs where it moves to a point: its xs and its ys. */
function pointsOf(d: string | null) {
  const xs: number[] = []
  const ys: number[] = []
  for (const [, cmd, args] of (d ?? "").matchAll(/([MLHV])([^MLHVZ]*)/g)) {
    const n = (args ?? "").trim().split(/\s+/).filter(Boolean).map(Number)
    if (cmd === "M" || cmd === "L") xs.push(n[0] ?? Number.NaN)
    if (cmd === "M" || cmd === "L") ys.push(n[1] ?? Number.NaN)
    if (cmd === "H") xs.push(n[0] ?? Number.NaN)
    if (cmd === "V") ys.push(n[0] ?? Number.NaN)
  }
  return { xs, ys }
}

/** An arrow's stem middle, foot, tip and width, from its outline. */
function arrowOf(path: Element) {
  const { xs, ys } = pointsOf(path.getAttribute("d"))
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  return { x: (left + right) / 2, width: right - left, foot: Math.max(...ys), tip: Math.min(...ys) }
}

const arrows = (root: Element) => [...root.querySelectorAll('[data-slot="chart-bound"]')]

const spark = (values: readonly Count[]) =>
  render(
    <Sparkline
      label="Started per day"
      categoryLabel="Day"
      points={values.map((value, i) => ({
        key: `d${String(i)}`,
        label: `Nov ${String(i)}`,
        value,
      }))}
    />,
  )
const lineOf = (container: HTMLElement) =>
  pointsOf(container.querySelector('[data-slot="chart-mark"]')?.getAttribute("d") ?? null)

describe("a lower bound on a Sparkline", () => {
  it("takes a small arrow up from its point, inside the line's box, under the dot", () => {
    const { container } = spark([12, 18, 15, { atLeast: 30 }, 22])
    const [arrow] = arrows(container)
    expect(arrows(container)).toHaveLength(1)
    expect(arrow?.getAttribute("fill")).toBe(BOUND_FILL)
    expect(arrow?.getAttribute("class")).toBe(BOUND_MARK)
    const drawn = arrowOf(arrow)
    const line = lineOf(container)
    expect(drawn.width).toBe(2 * SMALL_ARROW.half)
    expect(drawn.x).toBe(Math.round(line.xs[3] ?? 0))
    expect(drawn.foot).toBe(Math.floor(line.ys[3] ?? 0) - 2)
    // Its ground, 1 px around it, ends inside the 24 px box, which a KPI tile clips.
    expect(drawn.tip - 1).toBeGreaterThanOrEqual(0)
    const svg = container.querySelector("svg")
    const order = [...(svg?.querySelectorAll("[data-slot]") ?? [])].map((n) =>
      n.getAttribute("data-slot"),
    )
    expect(order).toEqual(["chart-mark", "chart-bounds", "chart-bound", "chart-dot"])
  })

  it("keeps room for the arrow only where it needs it: the same line under a low bound", () => {
    const exact = lineOf(spark([12, 18, 15, 30, 22]).container)
    cleanup()
    const low = lineOf(spark([{ atLeast: 12 }, 18, 15, 30, 22]).container)
    cleanup()
    const high = lineOf(spark([12, 18, 15, { atLeast: 30 }, 22]).container)
    expect(low).toEqual(exact)
    // Under a bound at the top the line's highest point sits 8 px down, a dot's 5 px without.
    expect(Math.min(...exact.ys)).toBe(5)
    expect(Math.min(...high.ys)).toBe(8)
    // The foot, zero, stays 5 px above the box's bottom: 12 of 30 lies 11 px * 12 / 30 above it.
    expect(high.ys[0]).toBeCloseTo(19 - (11 * 12) / 30)
  })

  it("keeps the arrow inside a box too short for that room, over its point", () => {
    // Above its point at the top of a 12 px line the arrow's tip stood at -2, cut by a tile.
    const { container } = render(
      <Sparkline
        label="Started per day"
        categoryLabel="Day"
        height={12}
        points={[1, 2, { atLeast: 9 }].map((value, i) => ({
          key: `d${String(i)}`,
          label: `Nov ${String(i)}`,
          value,
        }))}
      />,
    )
    const drawn = arrowOf(arrows(container)[0])
    expect(drawn.tip - 1).toBe(0)
    expect(drawn.foot).toBe(1 + SMALL_ARROW.height)
    expect(drawn.foot).toBeLessThanOrEqual(12)
  })
})

const columns = ["0:00", "6:00", "12:00", "18:00"].map((label, i) => ({
  key: `q${String(i)}`,
  label,
}))
const rows: ChartPoint[] = [
  { key: "mon", label: "Mon", values: { q0: 0, q1: 3, q2: 12, q3: 7 } },
  {
    key: "tue",
    label: "Tue",
    values: { q0: null, q1: { atLeast: 12 }, q2: 9, q3: { atLeast: 0 } },
  },
]

describe("a lower bound on a HeatGrid", () => {
  it("takes an arrow in the middle of its cell, none in its legend's keys", () => {
    width = 720
    const { container } = render(
      <HeatGrid label="Incidents" categoryLabel="Day" columns={columns} rows={rows} />,
    )
    const cells = [...container.querySelectorAll('[role="group"] [data-slot="heat-cell"]')]
    const bounded = cells.filter((cell) => arrows(cell).length > 0)
    // Tuesday's 6:00 in the top band and its 18:00, a bound of 0, in the lowest.
    expect(bounded.map((cell) => cells.indexOf(cell))).toEqual([5, 7])
    expect(bounded.map((cell) => cell.getAttribute("data-band"))).toEqual(["1", "5"])
    for (const cell of bounded) {
      const box = cell.querySelector("rect")
      const [x, w] = [Number(box?.getAttribute("x")), Number(box?.getAttribute("width"))]
      const [y, h] = [Number(box?.getAttribute("y")), Number(box?.getAttribute("height"))]
      const drawn = arrowOf(arrows(cell)[0])
      expect(drawn.width).toBe(2 * PLOT_ARROW.half)
      expect(drawn.x).toBe(Math.round(x + w / 2))
      expect(drawn.foot).toBe(Math.round(y + (h + PLOT_ARROW.height) / 2))
    }
    expect(arrows(container.querySelector('[data-slot="chart-legend"]') as Element)).toEqual([])
    expect(arrows(container)).toHaveLength(2)
  })

  it("cuts the arrow out of a strong band, whose mark under forced colours covers its head", () => {
    // In GrayText on a mark of CanvasText the arrow read as its ground's outline, hollow.
    width = 720
    // Bands of five from 0: 20 to 25 the top (1), 15 to 19, 10 to 14, 5 to 9, 0 to 4 (5).
    const values = [25, 17, 12, 7, 0]
    const bounded = [25, 17, 12, 7, 1].map((atLeast) => ({ atLeast }))
    const grid = [values, bounded].map((cells, r) => ({
      key: `r${String(r)}`,
      label: ["Mon", "Tue"][r] ?? "",
      values: Object.fromEntries(cells.map((v, c) => [`c${String(c)}`, v])),
    }))
    const five = values.map((_, c) => ({ key: `c${String(c)}`, label: `${String(c)}:00` }))
    const { container } = render(
      <HeatGrid label="Incidents" categoryLabel="Day" columns={five} rows={grid} />,
    )
    const drawn = arrows(container.querySelector('[role="group"]') as Element)
    const bands = drawn.map((arrow) => arrow.closest("[data-band]")?.getAttribute("data-band"))
    expect(new Set(bands)).toEqual(new Set(["1", "2", "3", "4", "5"]))
    // The mark fills from the foot: the whole cell in band 1, three quarters in band 2, half in
    // band 3, below the head of an arrow in the middle of a 22 px cell.
    drawn.forEach((arrow, i) => {
      const onMark = bands[i] === "1" || bands[i] === "2"
      const band = String(bands[i])
      expect(arrow.getAttribute("class"), band).toBe(onMark ? BOUND_ON_MARK : BOUND_MARK)
      expect(arrow.getAttribute("fill"), band).toBe(onMark ? BOUND_CUT_FILL : BOUND_FILL)
    })
  })

  it("takes none in a cell too narrow for an arrow, a year of days on a phone", () => {
    width = 360
    const days = Array.from({ length: 365 }, (_, i) => ({ key: `d${String(i)}`, label: String(i) }))
    const values = Object.fromEntries(days.map((d, i) => [d.key, i % 9 ? i % 7 : { atLeast: 5 }]))
    render(
      <HeatGrid
        label="Orders"
        categoryLabel="Kind"
        columns={days}
        rows={[{ key: "orders", label: "Orders", values }]}
      />,
    )
    expect(arrows(screen.getByRole("group", { name: "Orders" }))).toEqual([])
  })
})

describe("a lower bound on a HeatCalendar", () => {
  const days = YEAR.map((day) =>
    day.date === "2026-12-28" ? { ...day, value: { atLeast: 20 } } : day,
  )

  /**
   * The arrows of the calendar at `w` px, and the width of the rect its cells' edge is drawn on;
   * one year a test, as each test of `heat-calendar-year.test.tsx` draws it, which says why.
   */
  const at = (w: number) => {
    width = w
    const { container } = render(<HeatCalendar label="Orders per day" days={days} />)
    const cell = container.querySelector('[role="group"] [data-slot="heat-cell"] rect')
    return { arrows: arrows(container), inner: Number(cell?.getAttribute("width")) }
  }

  it("takes the small arrow in a cell of 13 px", () => {
    // In a 12 px cell (its band 10 px inside its edge) the small arrow's head with its ground left
    // under a pixel of the band on either side; in a narrow year's 10 px cell it took its width.
    const small = at(840)
    expect(small.inner).toBeCloseTo(12.04, 2)
    expect(small.arrows.map((arrow) => arrowOf(arrow).width)).toEqual([2 * SMALL_ARROW.half])
    expect(small.arrows[0]?.closest('[data-slot="heat-cell"]')).not.toBeNull()
  })

  it("takes the plot's arrow in a cell of 15 px", () => {
    const plot = at(960)
    expect(plot.inner).toBeGreaterThanOrEqual(14)
    expect(plot.arrows.map((arrow) => arrowOf(arrow).width)).toEqual([2 * PLOT_ARROW.half])
  })

  it("takes none in a cell narrower than 13 px", () => {
    const narrow = at(800)
    expect(narrow.inner).toBeLessThan(12)
    expect(narrow.arrows).toEqual([])
  })

  it("takes none in a narrow year's cells, which scroll", () => {
    expect(at(360).arrows).toEqual([])
  })
})

describe("a lower bound on MeterRows", () => {
  it("draws no arrow: the row's figure on screen says ≥", () => {
    width = 360
    const { container } = render(
      <MeterRows
        label="Outcomes"
        rows={[
          { key: "approved", label: "Approved", value: 301 },
          { key: "rejected", label: "Rejected", value: { atLeast: 63 } },
        ]}
      />,
    )
    expect(arrows(container)).toEqual([])
    expect(container.textContent).toContain(`≥${NBSP}63`)
  })
})
