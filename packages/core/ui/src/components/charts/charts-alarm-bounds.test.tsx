// @vitest-environment happy-dom
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import type { ChartPoint, ChartSeries, HeatCalendarDay } from "../../format/chart-types.js"
import type { Count } from "../../format/numbers.js"
import { BarChart } from "./BarChart.js"
import { HeatCalendar } from "./HeatCalendar.js"
import { HeatGrid } from "./HeatGrid.js"
import { LineChart } from "./LineChart.js"
import { BOUND_CUT_FILL, BOUND_FILL, BOUND_MARK, BOUND_ON_MARK } from "./chart-series.js"

/**
 * A page's alarm (`kind: "alarm"`, #768 slice 6) with lower bounds (`{ atLeast }`, slice 17): an
 * alarm series' bar, its bar beside a stack and its line's point take a lower bound's arrow
 * exactly where an incident series' would, by the bars' one rule: none on a bar under 11 px, from
 * 11 px inside its bar's edges, below zero cut out of a bar that holds it, else under its end, and
 * room under the plot only where such an arrow needs it. A cell of an alarm grid or calendar takes
 * it as an incident grid's does on each of the five red bands, cut out of the two strongest. Each
 * case is drawn twice, as the alarm and as incidents under the same label, and the arrows and the
 * plot's rows must match. The table says "at least" in the page's words, the alarm's refusals hold
 * with bounds, and the legend names the series, never an arrow. The paint in each mode is
 * `browser-alarm-bounds.test.ts`'s; happy-dom lays nothing out, so each test sets the width the
 * container measures.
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

const LATE: ChartSeries = { key: "late", label: "Late shipments", kind: "alarm" }
/** The same series as open incidents, under the alarm's label, so only the kind differs. */
const AS_INCIDENTS: ChartSeries = { ...LATE, kind: "incident" }
const PARTS: ChartSeries[] = [
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
]
const point = (i: number, values: ChartPoint["values"]): ChartPoint => ({
  key: `d${String(i)}`,
  label: `Nov ${String(i + 1)}`,
  values,
})
/** Each day's alarm: bounds above zero and at the axis' foot, -40, beside exact values. */
const LATE_DAYS = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    point(i, { late: [8, { atLeast: 12 }, 20, { atLeast: -40 }, -8][i % 5] ?? null }),
  )
/** A value as an exact one: a bound as its number. */
const exactly = (value: Count): Count =>
  typeof value === "object" && value ? value.atLeast : value
/** The same days exact: each bound as its number. */
const exact = (points: readonly ChartPoint[]) =>
  points.map((p) => ({
    ...p,
    values: Object.fromEntries(Object.entries(p.values).map(([k, v]) => [k, exactly(v)])),
  }))
/** A stack's days: wholes that are bounds by either part, the alarm's bounds, -50 the foot. */
const STACK_DAYS: readonly (readonly Count[])[] = [
  [{ atLeast: 15 }, 5, { atLeast: 3 }],
  [12, 8, 2],
  [20, 10, { atLeast: -50 }],
  [10, { atLeast: 10 }, 0],
]
/** Eight stacked days, the first four with the bounds and the next four the same days exact. */
const stackDays = (bounds: boolean) =>
  Array.from({ length: 8 }, (_, i) => {
    const row = STACK_DAYS[i % 4] ?? []
    const [completed, cancelled, late] = bounds && i < 4 ? row : row.map(exactly)
    return point(i, { completed, cancelled, late })
  })

/** Every x a path reaches: its M, L and H points and its arcs' ends. */
function xsOf(d: string | null): number[] {
  const xs: number[] = []
  for (const [, cmd, args] of (d ?? "").matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const n = (args ?? "").trim().split(/\s+/).filter(Boolean).map(Number)
    if (cmd === "M" || cmd === "L" || cmd === "H") xs.push(n[0] ?? Number.NaN)
    if (cmd === "A") xs.push(n[5] ?? Number.NaN)
  }
  return xs
}
const arrows = (root: Element) => [...root.querySelectorAll('[data-slot="chart-bound"]')]
/** Each arrow as drawn: its outline, its classes and its fill. */
const drawnArrows = (root: Element) =>
  arrows(root).map((a) => [a.getAttribute("d"), a.getAttribute("class"), a.getAttribute("fill")])
/** The lowest tick's row: under it the plot keeps the room an arrow under a bar's end needs. */
const lowestTick = (root: Element) =>
  Number(root.querySelector('[data-slot="chart-value-axis"] line')?.getAttribute("y1"))
const barWidth = (root: Element) => {
  const xs = xsOf(root.querySelector('[data-slot="chart-mark"]')?.getAttribute("d") ?? null)
  return Math.max(...xs) - Math.min(...xs)
}
/** What a chart draws for its lower bounds: its arrows, its lowest tick, its first bar's width. */
function drawn(element: ReactElement) {
  const { container } = render(element)
  const plot = container.querySelector('[role="group"]') as Element
  const at = { arrows: drawnArrows(plot), lowest: lowestTick(plot), bar: barWidth(plot) }
  const marks = [...plot.querySelectorAll('[data-slot="chart-mark"]')].map((m) => ({
    slot: m.getAttribute("data-series"),
    d: m.getAttribute("d"),
    xs: xsOf(m.getAttribute("d")),
  }))
  const cells = within(screen.getByRole("table", { hidden: true }))
    .getAllByRole("cell", { hidden: true })
    .map((c) => c.textContent)
  cleanup()
  return { ...at, marks, cells }
}
/** An arrow's stem middle, from its outline's xs. */
const middleOf = (d: string | null) => {
  const xs = xsOf(d)
  return (Math.min(...xs) + Math.max(...xs)) / 2
}

const bars = (series: ChartSeries[], points: ChartPoint[], extra: object = {}) => (
  <BarChart label="Late per day" categoryLabel="Day" series={series} points={points} {...extra} />
)

describe("a lower bound in a chart's alarm series", () => {
  it.each([
    // Twenty days at 304 px: bars of 10.92 px take no arrow, and the plot keeps no room under it.
    [20, 304, 10.92, 0],
    // At 312 px: bars of 11.24 px take each bound's, those below zero under their ends.
    [20, 312, 11.24, 8],
    // Eight days at 360 px: bars of 24 px, the bound below zero cut out of its bar.
    [8, 360, 24, 3],
  ] as const)(
    "on %i days at %i px (bars of %f px) draws %i arrows as incidents do",
    (n, w, bar, count) => {
      width = w
      const alarm = drawn(bars([LATE], LATE_DAYS(n)))
      const incidents = drawn(bars([AS_INCIDENTS], LATE_DAYS(n)))
      const plain = drawn(bars([LATE], exact(LATE_DAYS(n))))
      expect(alarm.bar).toBeCloseTo(bar, 2)
      expect(alarm.arrows).toHaveLength(count)
      expect(alarm.arrows).toEqual(incidents.arrows)
      expect(alarm.lowest).toBe(incidents.lowest)
      // Room under the plot only where an arrow hangs under a bar's end: bars of 11 to 12.9 px.
      if (bar > 11 && bar < 13) expect(alarm.lowest).toBeLessThan(plain.lowest)
      else expect(alarm.lowest).toBe(plain.lowest)
      for (const [d] of alarm.arrows) {
        const mark = alarm.marks.find((m) => Math.abs(middleOf(d) - middleOf(m.d)) <= 0.5)
        expect(mark?.slot).toBe("danger")
        expect(Math.min(...xsOf(d)) - 1).toBeGreaterThanOrEqual(Math.min(...(mark?.xs ?? [])))
        expect(Math.max(...xsOf(d)) + 1).toBeLessThanOrEqual(Math.max(...(mark?.xs ?? [])))
      }
      expect(alarm.cells.filter((c) => c?.startsWith("at least"))).toHaveLength(n === 8 ? 3 : 8)
    },
  )

  it("cuts the arrow out of an alarm bar below zero that holds it, as out of an incident bar", () => {
    width = 360
    const alarm = drawn(bars([LATE], LATE_DAYS(8)))
    // Points 1 and 6 above zero over their bars' ends, point 3 at -40 inside its 24 px bar.
    expect(alarm.arrows.map(([, classes]) => classes)).toEqual([
      BOUND_MARK,
      BOUND_ON_MARK,
      BOUND_MARK,
    ])
    expect(alarm.arrows.map(([, , fill]) => fill)).toEqual([BOUND_FILL, BOUND_CUT_FILL, BOUND_FILL])
  })

  it.each([
    // A stack and its alarm bar of 10 px: no arrow, no room; of 11 px: the whole's and the alarm's.
    [268, 10, 0],
    [272, 11, 4],
  ] as const)(
    "beside a stack at %i px (bars of %i px) draws %i arrows as incidents do",
    (w, bar, count) => {
      width = w
      const stack = { stack: { label: "Ended" } }
      const alarm = drawn(bars([...PARTS, LATE], stackDays(true), stack))
      const incidents = drawn(bars([...PARTS, AS_INCIDENTS], stackDays(true), stack))
      const plain = drawn(bars([...PARTS, LATE], stackDays(false), stack))
      const beside = alarm.marks.find((m) => m.slot === "danger")?.xs ?? []
      expect(Math.max(...beside) - Math.min(...beside)).toBe(bar)
      expect(alarm.arrows).toHaveLength(count)
      expect(alarm.arrows).toEqual(incidents.arrows)
      expect(alarm.lowest).toBe(incidents.lowest)
      // The alarm's -50 at the axis' foot hangs its arrow under its 11 px bar: the room for it.
      if (count > 0) expect(alarm.lowest).toBeLessThan(plain.lowest)
      else expect(alarm.lowest).toBe(plain.lowest)
    },
  )

  it("stands over the alarm's point on a line as over an incident series' point", () => {
    width = 480
    const SHIPPED = { key: "shipped", label: "Shipped" }
    const points = [
      point(0, { shipped: 40, late: 3 }),
      point(1, { shipped: 52, late: { atLeast: 6 } }),
      point(2, { shipped: { atLeast: 47 }, late: 5 }),
    ]
    const line = (series: ChartSeries) => (
      <LineChart
        label="Late per day"
        categoryLabel="Day"
        series={[SHIPPED, series]}
        points={points}
      />
    )
    const alarm = drawn(line(LATE))
    expect(alarm.arrows).toHaveLength(2)
    expect(alarm.arrows).toEqual(drawn(line(AS_INCIDENTS)).arrows)
    expect(alarm.cells).toEqual(["40", "3", "52", "at least 6", "at least 47", "5"])
  })
})

/** Five bands of five from 0: 20 to 25 the top (1), 15 to 19, 10 to 14, 5 to 9, 0 to 4 (5). */
const VALUES = [25, 17, 12, 7, 0]
const BOUNDED = [25, 17, 12, 7, 1].map((atLeast) => ({ atLeast }))

describe("a lower bound in an alarm's red bands", () => {
  const five = VALUES.map((_, c) => ({ key: `c${String(c)}`, label: `${String(c)}:00` }))
  const rows = [VALUES, BOUNDED].map((cells, r) => ({
    key: `r${String(r)}`,
    label: ["Mon", "Tue"][r] ?? "",
    values: Object.fromEntries(cells.map((v, c) => [`c${String(c)}`, v])),
  }))
  /** Each arrow's band and paint in a grid or a calendar of `kind`, and what its table says. */
  const cellsOf = (element: ReactElement) => {
    const { container } = render(element)
    const plot = container.querySelector('[role="group"]') as Element
    const bands = arrows(plot).map((a) => a.closest("[data-band]")?.getAttribute("data-band"))
    const said = [...container.querySelectorAll("table td")].map((td) => td.textContent)
    const at = { bands, arrows: drawnArrows(plot), said }
    cleanup()
    return at
  }

  it("draws a grid's arrows on each red band as an incident grid's, cut out of bands 1 and 2", () => {
    width = 720
    const grid = (kind: "alarm" | "incident") => (
      <HeatGrid label="Late shipments" categoryLabel="Day" columns={five} rows={rows} kind={kind} />
    )
    const alarm = cellsOf(grid("alarm"))
    expect(alarm.bands).toEqual(["1", "2", "3", "4", "5"])
    expect(alarm.arrows.map(([, classes]) => classes)).toEqual([
      ...[BOUND_ON_MARK, BOUND_ON_MARK],
      ...[BOUND_MARK, BOUND_MARK, BOUND_MARK],
    ])
    expect(alarm.arrows).toEqual(cellsOf(grid("incident")).arrows)
    expect(alarm.said.filter((s) => s?.startsWith("at least"))).toEqual(
      ["25", "17", "12", "7", "1"].map((n) => `at least ${n}`),
    )
  })

  it("draws a calendar's arrows on each red band as an incident calendar's, none on a phone", () => {
    const days: HeatCalendarDay[] = [...VALUES, ...BOUNDED].map((value, i) => ({
      date: `2026-03-${String(10 + i)}`,
      value,
    }))
    const calendar = (kind: "alarm" | "incident") => (
      <HeatCalendar
        label="Late shipments per day"
        days={days}
        from="2026-03-10"
        to="2026-03-19"
        kind={kind}
      />
    )
    width = 720
    const alarm = cellsOf(calendar("alarm"))
    expect(alarm.bands).toEqual(["1", "2", "3", "4", "5"])
    expect(alarm.arrows.map(([, , fill]) => fill)).toEqual([
      ...[BOUND_CUT_FILL, BOUND_CUT_FILL],
      ...[BOUND_FILL, BOUND_FILL, BOUND_FILL],
    ])
    expect(alarm.arrows).toEqual(cellsOf(calendar("incident")).arrows)
    expect(alarm.said.filter((s) => s?.startsWith("at least"))).toHaveLength(5)
    width = 360
    // The same days in a year's weeks on a phone: cells too narrow for an arrow, as incidents'.
    const year = (kind: "alarm" | "incident") => (
      <HeatCalendar
        label="Late shipments per day"
        days={days}
        from="2026-01-01"
        to="2026-12-31"
        kind={kind}
      />
    )
    expect(cellsOf(year("alarm")).arrows).toEqual([])
    expect(cellsOf(year("incident")).arrows).toEqual([])
  })
})

describe("an alarm with lower bounds beside other series", () => {
  it("is refused beside open incidents or a second alarm, bounds or not", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const incidents: ChartSeries = { key: "incidents", label: "Open incidents", kind: "incident" }
    const lost: ChartSeries = { key: "lost", label: "Lost", kind: "alarm" }
    const points = [point(0, { late: { atLeast: 4 }, incidents: { atLeast: 2 }, lost: 1 })]
    expect(() => render(bars([LATE, incidents], points))).toThrow(
      /^BarChart draws "incidents" of kind "incident" beside "late" of kind "alarm"/,
    )
    expect(() => render(bars([LATE, lost], points))).toThrow(
      /^BarChart draws "lost" of kind "alarm"/,
    )
    expect(() =>
      render(bars([...PARTS, LATE, incidents], points, { stack: { label: "All" } })),
    ).toThrow(/beside "late" of kind "alarm"/)
  })

  it("names the alarm in the legend in the page's words, and no arrow", () => {
    width = 480
    const SHIPPED = { key: "shipped", label: "Shipped" }
    const points = [
      point(0, { shipped: { atLeast: 40 }, late: { atLeast: 3 } }),
      point(1, { shipped: 30, late: 1 }),
    ]
    const { container } = render(bars([SHIPPED, LATE], points))
    const legend = container.querySelector('[data-slot="chart-legend"]') as Element
    expect(legend.textContent).toBe("ShippedLate shipments")
    expect(arrows(legend)).toEqual([])
    expect(container.textContent).not.toMatch(/incident/i)
  })
})
