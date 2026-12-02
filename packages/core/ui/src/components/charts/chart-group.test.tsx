// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { BarChart, type BarChartProps } from "./BarChart.js"
import { ChartGroup } from "./ChartGroup.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { LineChart } from "./LineChart.js"

/**
 * Small multiples in a `ChartGroup`: a named group that gives its charts of one unit one value
 * axis (the largest max and the smallest min any of them draws, a lower bound at its bound, an
 * unknown value not at all), starts every plot at one x so charts of the same points line up on
 * one time axis, keeps two units apart on axes of their own, gives every chart its height, and
 * adds nothing up across its charts. A group of one chart draws as the chart alone. happy-dom lays
 * nothing out, so each test sets the width the container measures.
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

const ORDERS: ChartSeries[] = [{ key: "orders", label: "Orders" }]
const days = (values: readonly unknown[], key = "orders"): ChartPoint[] =>
  values.map((value, i) => ({
    key: `d${String(i)}`,
    label: `Nov ${String(20 + i)}`,
    values: { [key]: value as ChartPoint["values"][string] },
  }))

/** A chart's root, by the name its plot and table carry. */
const chartOf = (name: string) =>
  screen.getByRole("group", { name }).closest<HTMLElement>("[data-slot$='-chart']")!
const ticksOf = (name: string) =>
  [...chartOf(name).querySelectorAll('[data-slot="chart-value-axis"] text')].map(
    (t) => t.textContent,
  )
const marksOf = (name: string) =>
  [...chartOf(name).querySelectorAll<SVGElement>('[data-slot="chart-mark"]')].map(
    (m) => m.getAttribute("d") ?? "",
  )
/** Where a chart's plot starts: its grid lines' left end, after the value axis' labels. */
const plotLeftOf = (name: string) =>
  chartOf(name).querySelector('[data-slot="chart-value-axis"] line')?.getAttribute("x1")

const bars = (label: string, values: readonly unknown[], props: Partial<BarChartProps> = {}) => (
  <BarChart label={label} categoryLabel="Day" series={ORDERS} points={days(values)} {...props} />
)

describe("ChartGroup", () => {
  it("is a named group, its charts one under the other by default", () => {
    const { container } = render(
      <ChartGroup label="Orders per region">
        {bars("North", [40, 30])}
        {bars("South", [20, 10])}
      </ChartGroup>,
    )
    const group = screen.getByRole("group", { name: "Orders per region" })
    expect(group.dataset.slot).toBe("chart-group")
    expect(group.firstElementChild?.getAttribute("class")).toBe("gap-section grid grid-cols-1")
    expect(
      within(group)
        .getAllByRole("table")
        .map((t) => t.querySelector("caption")?.textContent),
    ).toEqual(["North", "South"])
    expect(container.querySelectorAll('[data-slot="chart-group"]')).toHaveLength(1)
  })

  it("stands its charts side by side by the group's own width, as a PanelGrid's panels", () => {
    render(
      <ChartGroup label="Orders per region" columns={3} className="mt-2">
        {bars("North", [40])}
        {bars("South", [20])}
      </ChartGroup>,
    )
    const group = screen.getByRole("group", { name: "Orders per region" })
    expect(group.getAttribute("class")).toBe("@container/panels min-w-0 mt-2")
    expect(group.firstElementChild?.getAttribute("class")).toBe(
      "gap-section grid grid-cols-1 @min-[37.5rem]/panels:grid-cols-2 @min-[56.25rem]/panels:grid-cols-3",
    )
  })

  it("gives its charts of one unit one value axis, up to the largest max of them all", () => {
    render(bars("North", [40, 30]))
    // Alone, 40 takes an axis to 40.
    expect(ticksOf("North")).toEqual(["0", "20", "40"])
    cleanup()
    render(
      <ChartGroup label="Orders per region">
        {bars("North", [40, 30])}
        {bars("South", [130, 30])}
      </ChartGroup>,
    )
    expect(ticksOf("North")).toEqual(["0", "50", "100", "150"])
    expect(ticksOf("South")).toEqual(["0", "50", "100", "150"])
    // Equal values draw equal bars, at one place and one height: 30 on the second day of each.
    expect(marksOf("North")[1]).toBe(marksOf("South")[1])
    expect(marksOf("North")[0]).not.toBe(marksOf("South")[0])
  })

  it("spans the smallest min of them all, so a value below zero hangs alike in each", () => {
    render(
      <ChartGroup label="Net change per region">
        {bars("North", [40, -25])}
        {bars("South", [20, 10])}
      </ChartGroup>,
    )
    expect(ticksOf("North")).toEqual(["-50", "0", "50"])
    expect(ticksOf("South")).toEqual(["-50", "0", "50"])
  })

  it("counts a lower bound at its bound, which its bar reaches", () => {
    render(
      <ChartGroup label="Orders per region">
        {bars("North", [{ atLeast: 130 }, 30])}
        {bars("South", [20, 10])}
      </ChartGroup>,
    )
    expect(ticksOf("South")).toEqual(["0", "50", "100", "150"])
  })

  it("counts an unknown value not at all, so no axis grows for a value nobody read", () => {
    render(
      <ChartGroup label="Orders per region">
        {bars("North", [null, "130", Number.NaN])}
        {bars("South", [20, 10, 4])}
      </ChartGroup>,
    )
    expect(ticksOf("North")).toEqual(["0", "10", "20"])
    expect(ticksOf("South")).toEqual(["0", "10", "20"])
  })

  it("keeps two units apart, each on its own axis, every plot starting at one x", () => {
    render(
      <ChartGroup label="Orders and their time">
        {bars("Orders", [40, 30, 50])}
        <LineChart
          label="Median time to ship"
          categoryLabel="Day"
          unit="duration"
          series={[{ key: "orders", label: "Median" }]}
          points={days([5_400_000, 2_700_000, 3_600_000])}
        />
      </ChartGroup>,
    )
    expect(ticksOf("Orders")).toEqual(["0", "20", "40", "60"])
    expect(ticksOf("Median time to ship")).toEqual(["0", "30m 0s", "1h 0m", "1h 30m"])
    // The widest labels set every plot's start, so the days line up on one time axis.
    expect(plotLeftOf("Orders")).toBe(plotLeftOf("Median time to ship"))
    const line = chartOf("Median time to ship").querySelector('[data-slot="chart-mark"] path')
    const lineXs = [...(line?.getAttribute("d") ?? "").matchAll(/[ML]([\d.]+) /g)].map((m) =>
      Number(m[1]),
    )
    // A bar runs from its M's x to its last arc's end x.
    const barCentres = marksOf("Orders").map((d) => {
      const left = Number(/^M([\d.]+)/.exec(d)?.[1])
      const ends = [...d.matchAll(/A([^A-Z]*)/g)].map((m) => Number(m[1]?.trim().split(/\s+/)[5]))
      return (left + Math.max(...ends)) / 2
    })
    expect(lineXs).toHaveLength(3)
    lineXs.forEach((x, i) => expect(barCentres[i]).toBeCloseTo(x, 0))
  })

  it("draws a group of one chart as the chart alone", () => {
    const alone = render(bars("North", [40, -25, { atLeast: 30 }]))
    const markup = alone.container.innerHTML
    alone.unmount()
    render(<ChartGroup label="Orders">{bars("North", [40, -25, { atLeast: 30 }])}</ChartGroup>)
    expect(chartOf("North").outerHTML).toBe(markup)
  })

  it("adds nothing up across its charts: each keeps its own table, the group has none", () => {
    const { container } = render(
      <ChartGroup label="Orders per region">
        {bars("North", [40, 30])}
        {bars("South", [130, 40])}
      </ChartGroup>,
    )
    expect(container.querySelectorAll("table")).toHaveLength(2)
    const south = within(screen.getByRole("table", { name: "South" })).getAllByRole("row")
    expect(south.map((row) => row.textContent)).toEqual(["DayOrders", "Nov 20130", "Nov 2140"])
    const group = screen.getByRole("group", { name: "Orders per region" })
    expect(group.textContent).not.toContain("170")
    expect(group.textContent).not.toContain("70")
  })

  it("takes its axes back from a chart that leaves", () => {
    const { rerender } = render(
      <ChartGroup label="Orders per region">
        {bars("North", [40, 30])}
        {bars("South", [130, 40])}
      </ChartGroup>,
    )
    rerender(<ChartGroup label="Orders per region">{bars("North", [40, 30])}</ChartGroup>)
    expect(ticksOf("North")).toEqual(["0", "20", "40"])
  })
})
