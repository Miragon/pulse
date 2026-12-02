// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Fragment, type ReactNode } from "react"
import { BarChart } from "./BarChart.js"
import { ChartGroup } from "./ChartGroup.js"
import { LineChart } from "./LineChart.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"

/**
 * A lower bound in a `ChartGroup`: where a bar chart's arrows under its bars' ends below zero need
 * room under its lowest tick's line (`footRoom`), every chart of the group keeps the largest room
 * any of them needs, so the zero line stays on one row of each plot and equal values stand equally
 * tall: beside a bar chart without a bound, a line chart, a stack with an incident bar, a chart that
 * lacks a day, in columns, and a chart whose points join no order with the others'. A chart that
 * leaves takes its room back, and a group keeps none where no arrow needs it: at 1176 px, and under
 * a month on a phone, whose bars are too narrow to take an arrow. happy-dom lays nothing out, so
 * each test sets the width the container measures: 312 px, where twenty days' bars are 11.2 px
 * wide, too narrow to hold an arrow and wide enough to take one under their ends.
 */

let width = 312

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 312
})

const NET: ChartSeries[] = [{ key: "net", label: "Net change" }]
const day = (i: number, values: ChartPoint["values"]): ChartPoint => ({
  key: `d${String(i)}`,
  label: `Sep ${String(1 + i)}`,
  values,
})
/** Days of net change, a lower bound every week below zero, -40 at the axis' foot, or exact. */
const daysOf = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const low = i === 10 ? -40 : -24
    return { bound: i % 7 === 3, value: i % 7 === 3 ? low : [12, -8, 20, 6][i % 4] }
  })
/** Twenty days: their bars take an arrow at 312 px, under their ends below zero. */
const MONTH = daysOf(20)
const month = (bounds: boolean, days = MONTH) =>
  days.map(({ bound, value }, i) =>
    day(i, { net: bounds && bound ? { atLeast: value ?? 0 } : (value ?? null) }),
  )

const chartOf = (name: string) =>
  screen.getByRole("group", { name }).closest<HTMLElement>("[data-slot$='-chart']")!
/** The y of each value axis' line, the lowest first, by its label. */
const rowsOf = (name: string) =>
  Object.fromEntries(
    [...chartOf(name).querySelectorAll('[data-slot="chart-value-axis"] > g')].map((g) => [
      g.querySelector("text")?.textContent ?? "",
      Number(g.querySelector("line")?.getAttribute("y1")),
    ]),
  )
const marksOf = (name: string) =>
  [...chartOf(name).querySelectorAll('[data-slot="chart-mark"] path, path[data-slot="chart-mark"]')]
    .filter((m) => m.getAttribute("data-series") !== "incident")
    .map((m) => m.getAttribute("d") ?? "")
const arrowsOf = (name: string) =>
  [...chartOf(name).querySelectorAll('[data-slot="chart-bound"]')].map((arrow) => {
    const ys = [...(arrow.getAttribute("d") ?? "").matchAll(/[MV]\s*(?:[\d.-]+\s+)?([\d.-]+)/g)]
    return Math.max(...ys.map((m) => Number(m[1])))
  })
/** The lowest tick's row and the zero line's: what one scale and one zero row read. */
const scaleOf = (name: string) => {
  const rows = rowsOf(name)
  return { lowest: Math.max(...Object.values(rows)), zero: rows["0"] }
}

const net = (label: string, bounds = true, days = MONTH) => (
  <BarChart label={label} categoryLabel="Day" series={NET} points={month(bounds, days)} />
)
/** The group of `charts`, each a child of its own under its place as its key. */
const group = (charts: readonly ReactNode[], columns: 1 | 2 | 3 = 1) => (
  <ChartGroup label="A month" columns={columns}>
    {charts.map((chart, i) => (
      <Fragment key={String(i)}>{chart}</Fragment>
    ))}
  </ChartGroup>
)

/** The days' plot: 160 px from its foot at 170, the lowest tick risen 11 px for the -40's arrow. */
const ROOMY = { lowest: 159.5 }
const PLAIN = { lowest: 170.5 }

describe("a lower bound in a ChartGroup", () => {
  it("keeps the room one chart's arrows need under every plot: one zero row, equal values alike", () => {
    render(group([net("Bounds"), net("Exact", false)]))
    expect(scaleOf("Bounds")).toMatchObject(ROOMY)
    expect(scaleOf("Exact")).toEqual(scaleOf("Bounds"))
    // Every exact value stands as tall in both charts: the same outline, day by day.
    const exact = MONTH.flatMap(({ bound }, i) => (bound ? [] : [i]))
    const [bounds, plain] = [marksOf("Bounds"), marksOf("Exact")]
    expect(exact.map((i) => plain[i])).toEqual(exact.map((i) => bounds[i]))
    // Each arrow under its bar's end, its ground above the point labels, 24 px over the bottom.
    expect(arrowsOf("Bounds")).toHaveLength(3)
    for (const foot of arrowsOf("Bounds")) expect(foot + 1).toBeLessThanOrEqual(194 - 24)
  })

  it("keeps it under a line chart's plot too, whose crosshair ends on its lowest tick", () => {
    const line = (
      <LineChart
        label="Line"
        categoryLabel="Day"
        series={NET}
        points={month(true).map((p, i) => (i === 5 ? day(i, { net: { atLeast: 20 } }) : p))}
      />
    )
    render(group([net("Bounds"), line]))
    expect(scaleOf("Line")).toEqual(scaleOf("Bounds"))
    expect(scaleOf("Line")).toMatchObject(ROOMY)
    // The line's arrows stand over its points, none under the plot.
    expect(arrowsOf("Line")).toHaveLength(4)
    for (const foot of arrowsOf("Line")) expect(foot).toBeLessThan(ROOMY.lowest)
    const plot = screen.getByRole("group", { name: "Line" })
    fireEvent.focus(plot)
    fireEvent.keyDown(plot, { key: "Home" })
    const d = chartOf("Line").querySelector('[data-slot="chart-crosshair"]')?.getAttribute("d")
    const ends = [...(d ?? "").matchAll(/V\s*([\d.-]+)/g)].map((m) => Number(m[1]))
    expect(Math.max(...ends)).toBe(ROOMY.lowest - 0.5)
  })

  it("takes the room a stack's incident bar below zero needs, beside a chart without one", () => {
    const parts: ChartSeries[] = [
      { key: "completed", label: "Completed" },
      { key: "cancelled", label: "Cancelled" },
      { key: "incidents", label: "Open incidents", kind: "incident" },
    ]
    // Nine days: the stack and its incident bar 11 px wide, -50 the axis' foot.
    const points = Array.from({ length: 9 }, (_, i) =>
      day(i, { completed: 60, cancelled: 40, incidents: i === 4 ? { atLeast: -50 } : 2 }),
    )
    const stacked = (
      <BarChart
        label="Stacked"
        categoryLabel="Day"
        series={parts}
        points={points}
        stack={{ label: "Ended" }}
      />
    )
    const nine = month(false, MONTH.slice(0, 9))
    const plain = <BarChart label="Plain" categoryLabel="Day" series={NET} points={nine} />
    render(group([plain, stacked], 2))
    expect(arrowsOf("Stacked")).toHaveLength(1)
    expect(scaleOf("Stacked")).toMatchObject(ROOMY)
    expect(scaleOf("Plain")).toEqual(scaleOf("Stacked"))
  })

  it("draws no arrow on a day a chart lacks, and keeps the room under that chart's plot", () => {
    // Lacks the bounds' days: unknown on the group's point axis there, so no bar and no arrow.
    const lacking = month(true).filter((_, i) => i % 7 !== 3)
    lacking[0] = day(0, { net: { atLeast: 12 } })
    const sparse = <BarChart label="Sparse" categoryLabel="Day" series={NET} points={lacking} />
    render(group([net("Bounds"), sparse], 3))
    expect(arrowsOf("Sparse")).toHaveLength(1)
    expect(scaleOf("Sparse")).toEqual(scaleOf("Bounds"))
    expect(scaleOf("Sparse")).toMatchObject(ROOMY)
  })

  it("keeps it under a chart whose points join no order with the others', drawn on its own", () => {
    const ranked = ["Invoice", "Shipping", "Refund"].map((key, i) => ({
      key,
      label: key,
      values: { net: [20, -8, 6][i] ?? null },
    }))
    const own = <BarChart label="Ranked" categoryLabel="Process" series={NET} points={ranked} />
    render(group([net("Bounds"), own]))
    expect(chartOf("Ranked").querySelectorAll('[data-slot="chart-mark"]')).toHaveLength(3)
    expect(scaleOf("Ranked")).toEqual(scaleOf("Bounds"))
    expect(scaleOf("Ranked")).toMatchObject(ROOMY)
  })

  it("keeps it under a chart of another unit too, as every plot starts after the widest gutter", () => {
    // Seconds, whose labels ("30s") leave the bars 11 px: "1h 0m" left them 10.4 px, no arrow.
    const seconds = MONTH.map((_, i) => day(i, { net: 10_000 * (1 + (i % 3)) }))
    const time = (
      <LineChart label="Time" categoryLabel="Day" unit="duration" series={NET} points={seconds} />
    )
    render(group([net("Bounds"), time]))
    expect(scaleOf("Time").lowest).toBe(scaleOf("Bounds").lowest)
    expect(scaleOf("Time")).toMatchObject(ROOMY)
  })

  it("takes the room back from a chart that leaves", () => {
    // The exact month keeps its place, so the month with its bounds leaves the group alone.
    const { rerender } = render(group([net("Exact", false), net("Bounds")]))
    expect(scaleOf("Exact")).toMatchObject(ROOMY)
    rerender(group([net("Exact", false)]))
    expect(scaleOf("Exact")).toMatchObject(PLAIN)
  })

  it("keeps no room where no arrow needs it, as a chart alone", () => {
    width = 1176
    render(group([net("Bounds"), net("Exact", false)]))
    expect(scaleOf("Bounds")).toMatchObject(PLAIN)
    expect(scaleOf("Exact")).toEqual(scaleOf("Bounds"))
  })

  it("keeps none under a month on a phone, whose bars are too narrow to take an arrow", () => {
    // Bars 7.5 px wide: an arrow under the -40's end rose every plot's lowest tick 11 px for it.
    const days = daysOf(30)
    render(group([net("Bounds", true, days), net("Exact", false, days)]))
    expect(arrowsOf("Bounds")).toEqual([])
    expect(scaleOf("Bounds")).toMatchObject(PLAIN)
    expect(scaleOf("Exact")).toEqual(scaleOf("Bounds"))
  })
})
