// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { setFormatLocale } from "../../format/index.js"
import type { ChartPoint, ChartUnit } from "../../format/chart-types.js"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { BarChart } from "./BarChart.js"
import { LineChart } from "./LineChart.js"
import { MeterRows } from "./MeterRows.js"
import { Sparkline } from "./Sparkline.js"

/**
 * Each chart of the kit that takes values, in a unit of the page's own: its axis, its tooltip,
 * its table and its spoken words write the same figure, in the view's locale, a lower bound as
 * "at least" and an unknown value as "no value", never "count unknown".
 */

const NBSP = " "
const EUR: ChartUnit = { number: { style: "currency", currency: "EUR" } }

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

/** Revenue per day: above zero, below it, a lower bound, unknown. */
const DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { revenue: 1250.5 } },
  { key: "d2", label: "Nov 23", values: { revenue: -320 } },
  { key: "d3", label: "Nov 24", values: { revenue: { atLeast: 980 } } },
  { key: "d4", label: "Nov 25", values: { revenue: null } },
  { key: "d5", label: "Nov 26", values: { revenue: 4200 } },
]
const SERIES = [{ key: "revenue", label: "Revenue" }]
const FIGURES = ["€1,250.50", "-€320.00", "at least €980.00", "no value", "€4,200.00"]

const texts = (container: ParentNode, selector: string) =>
  [...container.querySelectorAll(selector)].map((node) => node.textContent)
const tableCells = () => within(screen.getByRole("table")).getAllByRole("cell")

describe("a chart in a unit of the page's", () => {
  it.each([
    ["BarChart", BarChart],
    ["LineChart", LineChart],
  ] as const)("%s writes its axis, table and tooltip in it", (_, Chart) => {
    const { container } = render(
      <Chart
        label="Revenue per day"
        categoryLabel="Day"
        unit={EUR}
        series={SERIES}
        points={DAYS}
      />,
    )
    expect(texts(container, '[data-slot="chart-value-axis"] text')).toEqual([
      "-€2,000",
      "€0",
      "€2,000",
      "€4,000",
      "€6,000",
    ])
    expect(tableCells().map((cell) => cell.textContent)).toEqual(FIGURES)
    const plot = screen.getByRole("group", { name: "Revenue per day" })
    const tip = () => container.querySelector('[data-slot="chart-tooltip"]')?.textContent
    fireEvent.focus(plot)
    expect(tip()).toContain("€4,200.00")
    fireEvent.keyDown(plot, { key: "ArrowLeft" })
    expect(tip()).toContain("—")
    fireEvent.keyDown(plot, { key: "ArrowLeft" })
    expect(tip()).toContain(`≥${NBSP}€980.00`)
    fireEvent.keyDown(plot, { key: "Home" })
    expect(tip()).toContain("€1,250.50")
  })

  it("writes them in the view's locale, the table's words in the kit's", () => {
    setFormatLocale({ language: "de", locale: "de-DE" })
    render(
      <LocaleProvider locale="de">
        <BarChart label="Umsatz" categoryLabel="Tag" unit={EUR} series={SERIES} points={DAYS} />
      </LocaleProvider>,
    )
    expect(tableCells().map((cell) => cell.textContent)).toEqual([
      `1.250,50${NBSP}€`,
      `-320,00${NBSP}€`,
      `mindestens 980,00${NBSP}€`,
      "kein Wert",
      `4.200,00${NBSP}€`,
    ])
  })

  it("Sparkline says its points in it", () => {
    render(
      <Sparkline
        label="Revenue per day"
        categoryLabel="Day"
        unit={EUR}
        points={DAYS.map((day) => ({ key: day.key, label: day.label, value: day.values.revenue }))}
      />,
    )
    expect(tableCells().map((cell) => cell.textContent)).toEqual(FIGURES)
  })

  it("refuses Intl's percent style, never writes a share a hundred times over", () => {
    const percent = { number: { style: "percent" } } as unknown as ChartUnit
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect(() =>
      render(
        <BarChart label="Share" categoryLabel="Day" unit={percent} series={SERIES} points={DAYS} />,
      ),
    ).toThrow(/never {"number":{"style":"percent"}}/)
  })
})

describe("MeterRows in a unit of the page's", () => {
  const meter = (unit?: "duration" | typeof EUR) =>
    render(
      <MeterRows
        label="Revenue per region"
        unit={unit}
        rows={[
          { key: "north", label: "North", value: 1500 },
          { key: "south", label: "South", value: 500 },
          { key: "west", label: "West", value: null },
        ]}
        total={2500}
      />,
    )

  it("shows each figure in it and says it in words, its share of the whole beside", () => {
    const { container } = meter(EUR)
    const rows = [...container.querySelectorAll('[data-slot="meter-row"]')]
    expect(rows.map((row) => row.querySelector('[aria-hidden="true"]')?.textContent)).toEqual([
      "€1,500.00",
      "€500.00",
      "—",
    ])
    expect(texts(container, ".sr-only")).toEqual(["€1,500.00", "€500.00", "no value"])
    expect(rows[0]?.textContent).toContain("60%")
    expect(rows[1]?.textContent).toContain("20%")
  })

  it("refuses percent from a page without types, since its shares are percentages already", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const percent = "percent" as unknown as "duration"
    expect(() => meter(percent)).toThrow(
      'MeterRows\' unit is "count", "duration" or { number }, never "percent".',
    )
  })

  it("shows durations as the kit writes them, counts by default", () => {
    const { container, unmount } = meter("duration")
    expect(texts(container, ".sr-only")).toEqual(["1s", "500ms", "no value"])
    unmount()
    const counts = meter()
    expect(texts(counts.container, ".sr-only")).toEqual(["1,500", "500", "count unknown"])
  })
})
