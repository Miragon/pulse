// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { BarChart, type BarChartProps } from "./BarChart.js"
import { ChartGroup } from "./ChartGroup.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"

/**
 * How a `ChartGroup` lines its charts' rows up: a group of one cell across the row in any columns,
 * every legend of a group in columns holding the tallest one's room so the plots of a row start
 * on one line, a page's `null` height read as none, and formats that write alike on one value
 * axis (the point axis: `chart-group-points.test.tsx`). happy-dom lays nothing out, so each test
 * sets the width the container measures, and a legend's item reaches 18 px below its list's top,
 * 36 px where its name runs past 16 characters, as if it took a second line.
 */

let width = 360

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function rect(
    this: HTMLElement,
  ) {
    const item = this.matches('[data-slot="chart-legend"] > li')
    const bottom = item ? ((this.textContent?.length ?? 0) > 16 ? 36 : 18) : 0
    return { width, height: 0, left: 0, top: 0, right: width, bottom, x: 0, y: 0 } as DOMRect
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 360
})

const ORDERS: ChartSeries[] = [{ key: "orders", label: "Orders" }]
/** Days `d<i>` labelled from Nov 20, each with its value. */
const days = (values: readonly unknown[]): ChartPoint[] =>
  values.map((value, i) => ({
    key: `d${String(i)}`,
    label: `Nov ${String(20 + i)}`,
    values: { orders: value as ChartPoint["values"][string] },
  }))

const chartOf = (name: string) =>
  screen.getByRole("group", { name }).closest<HTMLElement>("[data-slot$='-chart']")!
const ticksOf = (name: string) =>
  [...chartOf(name).querySelectorAll('[data-slot="chart-value-axis"] text')].map(
    (t) => t.textContent,
  )
const gridOf = (label: string) => screen.getByRole("group", { name: label }).firstElementChild

const bars = (label: string, points: ChartPoint[], props: Partial<BarChartProps> = {}) => (
  <BarChart label={label} categoryLabel="Day" series={ORDERS} points={points} {...props} />
)

describe("a group's rows", () => {
  it("draws a group of one cell across the row in any columns, and its columns once two", async () => {
    const group = (charts: ReactNode) => (
      <ChartGroup label="Orders per region" columns={2}>
        {charts}
      </ChartGroup>
    )
    const { rerender } = render(group(bars("North", days([40]))))
    expect(gridOf("Orders per region")?.getAttribute("class")).toBe("gap-section grid grid-cols-1")
    rerender(
      group(
        <>
          {bars("North", days([40]))}
          {bars("South", days([20]))}
        </>,
      ),
    )
    const columns = "gap-section grid grid-cols-1 @min-[37.5rem]/panels:grid-cols-2"
    await waitFor(() => expect(gridOf("Orders per region")?.getAttribute("class")).toBe(columns))
    rerender(group(bars("North", days([40]))))
    await waitFor(() =>
      expect(gridOf("Orders per region")?.getAttribute("class")).toBe(
        "gap-section grid grid-cols-1",
      ),
    )
  })

  it("holds the tallest legend's room in columns, so the plots of a row start on one line", () => {
    const parts = (a: string, b: string): ChartSeries[] => [
      { key: "orders", label: a },
      { key: "returns", label: b },
    ]
    render(
      <ChartGroup label="Orders per region" columns={3}>
        <BarChart
          label="North"
          categoryLabel="Day"
          series={parts("Orders", "Returns")}
          points={days([4])}
        />
        {bars("South", days([2]))}
        <BarChart
          label="East"
          categoryLabel="Day"
          series={parts("Completed instances", "Cancelled instances")}
          points={days([3])}
        />
      </ChartGroup>,
    )
    // East's legend takes two lines: North's holds that room, South's holds it empty.
    const legend = (name: string) => chartOf(name).firstElementChild as HTMLElement
    expect(legend("North").dataset.slot).toBe("chart-legend")
    expect(legend("North").style.minHeight).toBe("36px")
    expect(legend("South").dataset.slot).toBe("chart-legend-room")
    expect(legend("South").getAttribute("aria-hidden")).toBe("true")
    expect(legend("South").style.minHeight).toBe("36px")
    expect(legend("East").getAttribute("style")).toBeNull()
  })

  it("holds no room in one column, nor for a group of one chart", () => {
    const both: ChartSeries[] = [...ORDERS, { key: "returns", label: "Returns" }]
    const north = <BarChart label="North" categoryLabel="Day" series={both} points={days([4])} />
    render(
      <ChartGroup label="Stacked">
        {north}
        {bars("South", days([2]))}
      </ChartGroup>,
    )
    expect(chartOf("South").querySelector('[data-slot="chart-legend-room"]')).toBeNull()
    cleanup()
    render(
      <ChartGroup label="Alone" columns={2}>
        {north}
      </ChartGroup>,
    )
    expect(
      chartOf("North").querySelector('[data-slot="chart-legend"]')?.getAttribute("style"),
    ).toBe(null)
  })
})

describe("a chart's options in a group", () => {
  it("reads a page's null height as none, the group's height drawn", () => {
    render(
      <ChartGroup label="Orders per region" height={200}>
        {bars("North", days([40]), { height: null as never })}
      </ChartGroup>,
    )
    // The room above the plot (10 px), the plot, the point axis (24 px).
    expect(chartOf("North").querySelector("svg")?.getAttribute("height")).toBe("234")
  })

  it("gives formats that write alike one value axis", () => {
    const eur = { number: { style: "currency", currency: "EUR" } } as const
    const named = { number: { style: "currency", currency: "eur", maximumFractionDigits: 2 } }
    render(
      <ChartGroup label="Revenue per region">
        {bars("North", days([40]), { unit: eur })}
        {bars("South", days([400]), { unit: named as BarChartProps["unit"] })}
      </ChartGroup>,
    )
    expect(ticksOf("North")).toEqual(ticksOf("South"))
    expect(ticksOf("North").at(-1)).toBe("€400")
  })
})
