// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { formatDuration, setFormatLocale } from "../../format/index.js"
import type { ChartPoint, ChartReference, ChartUnit } from "../../format/chart-types.js"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { BarChart } from "./BarChart.js"
import { LineChart } from "./LineChart.js"
import { MeterRows } from "./MeterRows.js"
import { PLOT, REFERENCE_DASH } from "./chart-series.js"
import { Sparkline } from "./Sparkline.js"

/**
 * A chart's reference lines at a measured width: a neutral dashed line across the plot per
 * reference on a ground of the surface, its words on the plot and in a row of the table in the
 * chart's unit and the view's locale, never in the legend; the axis spans it, and the crosshair
 * leaves its words room. A reference the chart cannot draw throws. Crowded lines, the zero line
 * and a reader's font size: `charts-references-room.test.tsx`. happy-dom lays nothing out, so
 * each test sets the width the container measures.
 */

let width = 720

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-US" })
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setFormatLocale(undefined)
  width = 720
})

/** Orders and returns per day, the orders below the target of 500 every day. */
const DAYS: ChartPoint[] = [120, 340, 260, 300, 180].map((orders, i) => ({
  key: `d${String(i)}`,
  label: `Nov ${String(20 + i)}`,
  values: { orders, returns: Math.round(orders / 4) },
}))
const SERIES = [
  { key: "orders", label: "Orders" },
  { key: "returns", label: "Returns" },
]
const TARGET: ChartReference[] = [{ value: 500, label: "Target" }]

const texts = (container: ParentNode, selector: string) =>
  [...container.querySelectorAll(selector)].map((node) => node.textContent)
const referenceLines = (container: ParentNode) => [
  ...container.querySelectorAll('[data-slot="chart-reference"]'),
]

const CHARTS = [
  ["BarChart", BarChart],
  ["LineChart", LineChart],
] as const

describe("a chart's reference line", () => {
  it.each(CHARTS)("%s draws it dashed across the plot, its words on it", (_, Chart) => {
    const { container } = render(
      <Chart
        label="Orders per day"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        references={TARGET}
      />,
    )
    const [line, ...more] = referenceLines(container)
    expect(more).toEqual([])
    expect(line?.getAttribute("class")).toBe(PLOT.reference)
    expect(line?.getAttribute("stroke-dasharray")).toBe(REFERENCE_DASH)
    // From the plot's left, where the gutter ends, to its right edge, on a whole pixel's row,
    // on a ground of the surface on that row alone, so the dash reads over a bar or a line.
    const left = container.querySelector('[data-slot="chart-value-axis"] line')?.getAttribute("x1")
    const d = line?.getAttribute("d")
    expect(d).toMatch(new RegExp(`^M${String(left)} \\d+\\.5 H720$`))
    const ground = container.querySelector('[data-slot="chart-reference-ground"]')
    expect([ground?.getAttribute("d"), ground?.getAttribute("class")]).toEqual([d, PLOT.ground])
    const words = container.querySelector('[data-slot="chart-reference-label"]')
    expect(words?.textContent).toBe("Target: 500")
    expect(words?.getAttribute("paint-order")).toBe("stroke")
    expect(words?.getAttribute("class")).toContain("fill-muted-foreground")
    expect(words?.getAttribute("class")).toContain("stroke-card")
    // Never in the legend: the legend names the series, the words name the line.
    expect(container.querySelector('[data-slot="chart-legend"]')?.textContent).toBe("OrdersReturns")
  })

  it.each(CHARTS)("%s spans it on the axis, zero among the ticks, on a tick's row", (_, Chart) => {
    const { container } = render(
      <Chart
        label="Orders per day"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        references={TARGET}
      />,
    )
    // The orders reach 340; the axis reaches the target of 500 too.
    expect(texts(container, '[data-slot="chart-value-axis"] text')).toEqual([
      "0",
      "200",
      "400",
      "600",
    ])
    const { container: at } = render(
      <Chart
        label="Orders"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        references={[{ value: 400, label: "Plan" }]}
      />,
    )
    // On the tick of 400, the tick keeps its label and hairline; the reference's ground of the
    // surface lies over the hairline, so the dash's gaps show the surface, never the hairline.
    const ticks = [...at.querySelectorAll('[data-slot="chart-value-axis"] > g')]
    expect(ticks.map((tick) => tick.textContent)).toEqual(["0", "200", "400"])
    const top = ticks[2]?.querySelector("line")?.getAttribute("y1")
    const ground = at.querySelector('[data-slot="chart-reference-ground"]')
    expect(ground?.getAttribute("d")).toContain(` ${String(top)} H`)
  })

  it.each(CHARTS)("%s names it in a row of its table, never a point's", (_, Chart) => {
    render(
      <Chart
        label="Orders per day"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        references={[...TARGET, { value: 50, label: "Floor" }]}
      />,
    )
    const table = screen.getByRole("table")
    const footer = table.querySelector("tfoot")
    expect(within(table).getAllByRole("row")).toHaveLength(1 + DAYS.length + 2)
    expect(texts(footer ?? table, "th")).toEqual(["Target: 500", "Floor: 50"])
    expect(footer?.querySelector("th")?.getAttribute("colspan")).toBe("3")
    expect(footer?.querySelector("th")?.getAttribute("scope")).toBe("row")
    expect(table.querySelector("caption")?.textContent).toBe("Orders per day")
  })

  it("writes its value in the chart's unit, its words in the view's locale", () => {
    const eur: ChartUnit = { number: { style: "currency", currency: "EUR" } }
    const limit = [{ value: 4000, label: "Limit" }]
    const { container, unmount } = render(
      <BarChart
        label="Revenue"
        categoryLabel="Day"
        unit={eur}
        series={SERIES}
        points={DAYS}
        references={limit}
      />,
    )
    expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual(["Limit: €4,000.00"])
    expect(texts(container, "tfoot th")).toEqual(["Limit: €4,000.00"])
    unmount()
    setFormatLocale({ language: "de", locale: "de-DE" })
    const german = render(
      <LocaleProvider locale="de">
        <LineChart
          label="Dauer"
          categoryLabel="Tag"
          unit="duration"
          series={SERIES}
          points={DAYS}
          references={[{ value: 5_400_000, label: "Ziel" }]}
        />
      </LocaleProvider>,
    )
    // The kit's German duration, `1 h 30 Min.`, never the English `1h 30m`.
    expect(texts(german.container, "tfoot th")).toEqual([`Ziel: ${formatDuration(5_400_000)}`])
    expect(formatDuration(5_400_000)).not.toBe("1h 30m")
  })

  it("leaves the crosshair room around its words, whole beside them", () => {
    const { container } = render(
      <LineChart
        label="Orders per day"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        references={TARGET}
      />,
    )
    const plot = screen.getByRole("group", { name: "Orders per day" })
    const path = () => container.querySelector('[data-slot="chart-crosshair"]')?.getAttribute("d")
    // The latest point, at the plot's right: the words at its left leave it whole bar the zero line.
    fireEvent.focus(plot)
    expect(path()?.match(/M/g)).toHaveLength(1)
    // The first point, under the words: broken around them as well.
    fireEvent.keyDown(plot, { key: "Home" })
    expect(path()?.match(/M/g)).toHaveLength(2)
  })

  it("draws none by default: no line, no words, no row", () => {
    const { container } = render(
      <BarChart label="Orders per day" categoryLabel="Day" series={SERIES} points={DAYS} />,
    )
    expect(container.querySelector('[data-slot="chart-references"]')).toBeNull()
    expect(container.querySelector("tfoot")).toBeNull()
  })

  it.each(CHARTS)("%s refuses a lower bound, an unknown value and a bare number", (_, Chart) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    for (const value of [{ atLeast: 500 }, null, "500"]) {
      const references = [{ value, label: "Target" }] as unknown as ChartReference[]
      expect(() =>
        render(
          <Chart
            label="Orders"
            categoryLabel="Day"
            series={SERIES}
            points={DAYS}
            references={references}
          />,
        ),
      ).toThrow(/reference is \{ value, label \}, a finite number in the chart's unit/)
    }
  })

  it("is BarChart's and LineChart's: a sparkline or a meter has no plot for its words", () => {
    const line = [{ key: "d1", label: "Nov 20", value: 3 }]
    const rows = [{ key: "a", label: "A", value: 3 }]
    // @ts-expect-error Sparkline takes no references: 24 px, no axis and no room for words.
    render(<Sparkline label="Orders" categoryLabel="Day" points={line} references={TARGET} />)
    // @ts-expect-error MeterRows takes no references: its bars are shares of one whole.
    render(<MeterRows label="Outcomes" rows={rows} references={TARGET} />)
    expect(document.querySelector('[data-slot="chart-references"]')).toBeNull()
  })
})
