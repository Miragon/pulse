// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { useState, type ReactNode } from "react"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import { SectionState } from "../SectionState.js"
import { BarChart } from "./BarChart.js"
import { ChartGroup } from "./ChartGroup.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { LineChart } from "./LineChart.js"

/**
 * The one point axis of a `ChartGroup`: its charts' points joined by key, a day one chart lacks
 * unknown there, and a chart whose points join no order with those of the charts before it
 * (another order, days of its own between the same two, no day in common) drawn on its own
 * points as it would alone, the others still lined up. Whether points join is the data's, which
 * every read may change, so a chart whose points change order or keys while it stays draws them
 * and never fails its section; a key twice in one chart does. happy-dom lays nothing out, so each
 * test sets the width the container measures.
 */

let width = 360
let errors: MockInstance<typeof console.error>

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
  errors = vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 360
})

const ORDERS: ChartSeries[] = [{ key: "orders", label: "Orders" }]
const FAILED = UI_MESSAGES.en.sectionState.renderFailed
const UNKNOWN = UI_MESSAGES.en.count.unknown
/** Days `d<i>` labelled from Nov 20, each with its value, for the days of `at` (all by default). */
const days = (values: readonly unknown[], at = values.map((_, i) => i)): ChartPoint[] =>
  at.map((i, n) => ({
    key: `d${String(i)}`,
    label: `Nov ${String(20 + i)}`,
    values: { orders: values[n] as ChartPoint["values"][string] },
  }))

const chartOf = (name: string) =>
  screen.getByRole("group", { name }).closest<HTMLElement>("[data-slot$='-chart']")!
/** A chart's point labels, each with its x. */
const labelsOf = (name: string) =>
  [...chartOf(name).querySelectorAll('[data-slot="chart-point-axis"] text')].map(
    (t) => `${t.textContent ?? ""}@${t.getAttribute("x") ?? ""}`,
  )
const rowsOf = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("row")
    .map((row) => row.textContent)
/** The middle of each bar, from its M's x to its last arc's end x. */
const barCentres = (name: string) =>
  [...chartOf(name).querySelectorAll('[data-slot="chart-mark"]')].map((mark) => {
    const d = mark.getAttribute("d") ?? ""
    const left = Number(/^M([\d.]+)/.exec(d)?.[1])
    const ends = [...d.matchAll(/A([^A-Z]*)/g)].map((m) => Number(m[1]?.trim().split(/\s+/)[5]))
    return (left + Math.max(...ends)) / 2
  })
/** A line's points, each `M` or `L` with its x: an `M` after the first where the line breaks. */
const lineOf = (name: string) =>
  [
    ...(
      chartOf(name).querySelector('[data-slot="chart-mark"] path')?.getAttribute("d") ?? ""
    ).matchAll(/([ML])([\d.]+) /g),
  ].map((m) => ({ move: m[1] === "M", x: Number(m[2]) }))
const regionOf = (name: string) => screen.getByRole("region", { name }).textContent

const bars = (label: string, points: ChartPoint[]) => (
  <BarChart label={label} categoryLabel="Day" series={ORDERS} points={points} />
)
const median = (points: ChartPoint[]) => (
  <LineChart
    label="Median time to ship"
    categoryLabel="Day"
    unit="duration"
    series={[{ key: "orders", label: "Median" }]}
    points={points}
  />
)
/** A chart in its own section, as a page that reads each chart apart holds it. */
const section = (name: string, chart: ReactNode) => (
  <section aria-label={name}>
    <SectionState state={{ data: [] }} onRetry={() => undefined}>
      {() => chart}
    </SectionState>
  </section>
)

describe("one point axis", () => {
  it("lines its charts' days up by key, a day one chart lacks unknown there", () => {
    render(
      <ChartGroup label="Orders and their time">
        {bars("Orders", days([40, 30, 50, 20]))}
        {median(days([5_400_000, 2_700_000, 3_600_000, 1_800_000], [0, 1, 3, 4]))}
      </ChartGroup>,
    )
    // Both draw the five days at one place each: the orders lack Nov 24, the time Nov 22.
    expect(labelsOf("Orders")).toEqual(labelsOf("Median time to ship"))
    expect(rowsOf("Orders").at(-1)).toBe(`Nov 24${UNKNOWN}`)
    expect(rowsOf("Median time to ship")).toHaveLength(6)
    const line = lineOf("Median time to ship")
    // The line breaks at Nov 22, and each day it has stands over that day's bar.
    expect(line.map((at) => at.move)).toEqual([true, false, true, false])
    const centres = barCentres("Orders")
    expect(centres).toHaveLength(4)
    ;[0, 1, 3].forEach((day, i) => expect(line[i]?.x).toBeCloseTo(centres[day] ?? 0, 0))
  })

  it("draws a chart whose points join no order with those before it on its own points", () => {
    render(
      <ChartGroup label="Orders per region">
        {section("North", bars("North", days([40, 30, 20])))}
        {section("South", bars("South", days([10, 20, 30], [2, 1, 0])))}
        {section("East", bars("East", days([5, 15], [0, 2])))}
      </ChartGroup>,
    )
    // South keeps its own order, as alone; East lies on North's days, Nov 21 unknown there.
    expect(rowsOf("South")).toEqual(["DayOrders", "Nov 2210", "Nov 2120", "Nov 2030"])
    expect(rowsOf("East")).toEqual(["DayOrders", "Nov 205", `Nov 21${UNKNOWN}`, "Nov 2215"])
    expect(labelsOf("East")).toEqual(labelsOf("North"))
    expect(regionOf("South")).not.toContain(FAILED)
    expect(errors).not.toHaveBeenCalled()
  })

  it("draws charts of days of their own between the same two, or none in common, on their own", () => {
    render(
      <ChartGroup label="Orders per region">
        {section("North", bars("North", days([40, 30, 20], [0, 1, 3])))}
        {section("South", bars("South", days([10, 20, 30], [0, 2, 3])))}
        {section("West", bars("West", days([5, 6], [8, 9])))}
      </ChartGroup>,
    )
    expect(rowsOf("North")).toEqual(["DayOrders", "Nov 2040", "Nov 2130", "Nov 2320"])
    expect(rowsOf("South")).toEqual(["DayOrders", "Nov 2010", "Nov 2220", "Nov 2330"])
    expect(rowsOf("West")).toEqual(["DayOrders", "Nov 285", "Nov 296"])
    expect(errors).not.toHaveBeenCalled()
  })

  it("fails the section of a chart that holds a key twice, in a group of one too", () => {
    render(
      <ChartGroup label="Orders">
        {section("North", bars("North", days([4, 3], [0, 0])))}
      </ChartGroup>,
    )
    expect(regionOf("North")).toContain(FAILED)
    expect(regionOf("North")).toContain(
      `BarChart in a ChartGroup takes each point's key once, never "d0" twice`,
    )
  })

  it("takes its points back from a chart that leaves", () => {
    const { rerender } = render(
      <ChartGroup label="Orders per region">
        {bars("North", days([40, 30]))}
        {bars("South", days([10, 20, 30]))}
      </ChartGroup>,
    )
    expect(rowsOf("North")).toHaveLength(4)
    rerender(<ChartGroup label="Orders per region">{bars("North", days([40, 30]))}</ChartGroup>)
    expect(rowsOf("North")).toHaveLength(3)
  })
})

describe("data that change while their chart stays", () => {
  it("draws a group of one as the chart alone when its values change, its axis with them", () => {
    const alone = render(bars("North", days([40, 30])))
    const markup = alone.container.innerHTML
    alone.unmount()
    const group = (values: number[]) => (
      <ChartGroup label="Orders">{section("North", bars("North", days(values)))}</ChartGroup>
    )
    const { rerender } = render(group([1_300, -250]))
    rerender(group([40, 30]))
    expect(chartOf("North").outerHTML).toBe(markup)
  })

  it("draws a group of one as the chart alone when its points change order", () => {
    const ranked = (order: [string, number][]): ChartPoint[] =>
      order.map(([key, orders]) => ({ key, label: key, values: { orders } }))
    const after = ranked([
      ["Shipping", 40],
      ["Invoice", 20],
      ["Refund", 10],
    ])
    const alone = render(bars("Incidents", after))
    const markup = alone.container.innerHTML
    alone.unmount()
    const group = (points: ChartPoint[]) => (
      <ChartGroup label="Incidents per process">
        {section("Ranked", bars("Incidents", points))}
      </ChartGroup>
    )
    const { rerender } = render(
      group(
        ranked([
          ["Invoice", 30],
          ["Shipping", 20],
          ["Refund", 10],
        ]),
      ),
    )
    // A refresh brings the same processes in a new order.
    rerender(group(after))
    expect(regionOf("Ranked")).not.toContain(FAILED)
    expect(chartOf("Incidents").outerHTML).toBe(markup)
    expect(errors).not.toHaveBeenCalled()
  })

  it("draws every chart's new days when all move to days of their own at once", () => {
    const group = (at: number[]) => (
      <ChartGroup label="Orders and their time">
        {section("Orders", bars("Orders", days([40, 30, 50], at)))}
        {section("Time", median(days([5_400_000, 2_700_000, 3_600_000], at)))}
      </ChartGroup>
    )
    const { rerender } = render(group([0, 1, 2]))
    rerender(group([7, 8, 9]))
    expect(rowsOf("Orders")).toEqual(["DayOrders", "Nov 2740", "Nov 2830", "Nov 2950"])
    expect(rowsOf("Median time to ship")).toHaveLength(4)
    expect(labelsOf("Orders")).toEqual(labelsOf("Median time to ship"))
    expect(errors).not.toHaveBeenCalled()
  })

  it("draws a page's next week, its state switching every chart's days at once", () => {
    function Weeks() {
      const [week, setWeek] = useState(0)
      const at = [0, 1, 2].map((day) => day + week * 7)
      return (
        <>
          <button type="button" onClick={() => setWeek(1)}>
            Next week
          </button>
          <ChartGroup label="Orders per region">
            {section("North", bars("North", days([40, 30, 20], at)))}
            {section("South", bars("South", days([10, 20, 30], at)))}
          </ChartGroup>
        </>
      )
    }
    render(<Weeks />)
    fireEvent.click(screen.getByRole("button", { name: "Next week" }))
    expect(rowsOf("North")).toEqual(["DayOrders", "Nov 2740", "Nov 2830", "Nov 2920"])
    expect(rowsOf("South")).toEqual(["DayOrders", "Nov 2710", "Nov 2820", "Nov 2930"])
    expect(labelsOf("North")).toEqual(labelsOf("South"))
    expect(errors).not.toHaveBeenCalled()
  })

  it("lines a chart up again once its points join the others' again", () => {
    const group = (south: number[]) => (
      <ChartGroup label="Orders per region">
        {section("North", bars("North", days([40, 30, 20])))}
        {section("South", bars("South", days([10, 20], south)))}
      </ChartGroup>
    )
    const { rerender } = render(group([0, 2]))
    expect(rowsOf("South")).toEqual(["DayOrders", "Nov 2010", `Nov 21${UNKNOWN}`, "Nov 2220"])
    rerender(group([2, 0]))
    expect(rowsOf("South")).toEqual(["DayOrders", "Nov 2210", "Nov 2020"])
    rerender(group([0, 2]))
    expect(labelsOf("South")).toEqual(labelsOf("North"))
    expect(errors).not.toHaveBeenCalled()
  })
})
