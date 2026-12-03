// @vitest-environment happy-dom
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { userFacingTexts } from "../../render-scan.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { BarChart } from "./BarChart.js"
import { LineChart } from "./LineChart.js"
import { MeterRows, type MeterRow } from "./MeterRows.js"

/**
 * A page's own alarm as a chart's one red series (owner decision K3 of #768): `kind: "alarm"`
 * draws on the danger slot as an incident series does, beside the ramp's two, named by the page's
 * words; never beside open incidents or a second alarm, which a chart refuses in words that name
 * it; in a stack a bar of its own beside the stack, never a part; on a meter's row as well. What
 * the chart says names the page's words, never incidents. The paint in each mode is
 * `browser-page-alarm.test.ts`'s.
 */

let width = 480

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  width = 480
})

const LATE: ChartSeries = { key: "late", label: "Late shipments", kind: "alarm" }
const SHIPPED: ChartSeries = { key: "shipped", label: "Shipped" }
const RETURNED: ChartSeries = { key: "returned", label: "Returned" }
const INCIDENTS: ChartSeries = { key: "incidents", label: "Open incidents", kind: "incident" }

const DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { shipped: 40, returned: 6, late: 3 } },
  { key: "d2", label: "Nov 23", values: { shipped: 52, returned: 4, late: 0 } },
  { key: "d3", label: "Nov 24", values: { shipped: 47, returned: 9, late: 5 } },
]

const marks = (container: HTMLElement) => [
  ...container.querySelectorAll<SVGElement>('[data-slot="chart-mark"]'),
]
const slots = (container: HTMLElement) => marks(container).map((mark) => mark.dataset.series)

const bars = (series: ChartSeries[], extra: object = {}) => (
  <BarChart
    label="Shipments per day"
    categoryLabel="Day"
    series={series}
    points={DAYS}
    {...extra}
  />
)
const lines = (series: ChartSeries[]) => (
  <LineChart label="Shipments per day" categoryLabel="Day" series={series} points={DAYS} />
)

/** What a reader meets in a chart's markup, in a locale: its text and its text attributes. */
const said = (element: ReactElement, locale: string) =>
  userFacingTexts(renderToStaticMarkup(<LocaleProvider locale={locale}>{element}</LocaleProvider>))
    .map((text) => text.value)
    .join(" | ")

describe("a chart's alarm series", () => {
  it("draws a bar in the danger tone beside the ramp's two, named in the legend in the page's words", () => {
    const { container } = render(bars([SHIPPED, LATE, RETURNED]))
    expect(slots(container)).toEqual([
      ...["first", "danger", "second"],
      ...["first", "second"],
      ...["first", "danger", "second"],
    ])
    for (const mark of marks(container).filter((m) => m.dataset.series === "danger")) {
      expect(mark.getAttribute("class")).toContain("fill-danger")
    }
    const legend = container.querySelector('[data-slot="chart-legend"]')
    expect(legend?.textContent).toBe("ShippedLate shipmentsReturned")
    expect(screen.getByRole("columnheader", { name: "Late shipments", hidden: true })).toBeTruthy()
  })

  it("draws a solid line in the danger tone, the second ramp series still dashed", () => {
    const { container } = render(lines([SHIPPED, RETURNED, LATE]))
    const paths = marks(container).map((mark) => mark.querySelector("path"))
    expect(paths.map((path) => path?.getAttribute("class"))).toEqual([
      expect.stringContaining("stroke-chart-1"),
      expect.stringContaining("stroke-chart-2"),
      expect.stringContaining("stroke-danger"),
    ])
    expect(paths.map((path) => path?.getAttribute("stroke-dasharray") ?? null)).toEqual([
      null,
      "6 4",
      null,
    ])
  })

  it("stands beside a stack as a bar of its own, never a part, the stack its parts' whole", () => {
    const { container } = render(bars([SHIPPED, RETURNED, LATE], { stack: { label: "All" } }))
    expect(slots(container)).toEqual([
      ...["first", "second", "danger"],
      ...["first", "second"],
      ...["first", "second", "danger"],
    ])
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect(() => render(bars([LATE], { stack: { label: "All" } }))).toThrow(
      /a red series, open incidents or the page's alarm, is never a part/,
    )
  })

  it.each([
    ["BarChart", bars],
    ["LineChart", lines],
  ] as const)(
    "%s refuses an alarm beside open incidents or a second alarm, naming itself",
    (chart, draw) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined)
      expect(() => render(draw([SHIPPED, INCIDENTS, LATE]))).toThrow(
        new RangeError(
          `${chart} draws "late" of kind "alarm" beside "incidents" of kind "incident": a chart draws the page's alarm alone in red, never beside open incidents or a second alarm, which would read as one. Draw the alarm in a chart of its own.`,
        ),
      )
      const lost: ChartSeries = { key: "lost", label: "Lost", kind: "alarm" }
      expect(() => render(draw([LATE, lost]))).toThrow(/beside "late" of kind "alarm"/)
    },
  )

  it.each(["en", "de"])("says the page's words and no incident in %s", (locale) => {
    const texts = said(bars([SHIPPED, LATE, RETURNED]), locale)
    expect(texts).toContain("Late shipments")
    expect(texts).not.toMatch(/incident/i)
  })
})

describe("a meter's alarm row", () => {
  const ROWS: MeterRow[] = [
    { key: "on-time", label: "On time", value: 312 },
    { key: "late", label: "Late", value: 28, kind: "alarm" },
  ]
  const fills = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-slot="meter-fill"]')].map((fill) =>
      fill.getAttribute("class"),
    )

  it("paints its bar in the danger tone, the other rows on the ramp", () => {
    const { container } = render(<MeterRows label="Deliveries" rows={ROWS} />)
    expect(fills(container)).toEqual([
      expect.stringContaining("bg-chart-1"),
      expect.stringContaining("bg-danger"),
    ])
  })

  it("draws a kind it does not know on the ramp, never a bar without a colour", () => {
    const odd = [{ key: "odd", label: "Odd", value: 4, kind: "danger" }] as unknown as MeterRow[]
    const { container } = render(<MeterRows label="Deliveries" rows={odd} />)
    expect(fills(container)).toEqual([expect.stringContaining("bg-chart-1")])
  })

  it("refuses the alarm beside an incident row or a second alarm, as a chart does", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const incident: MeterRow = {
      key: "incidents",
      label: "Open incidents",
      value: 2,
      kind: "incident",
    }
    expect(() => render(<MeterRows label="Deliveries" rows={[...ROWS, incident]} />)).toThrow(
      /^MeterRows draws "incidents" of kind "incident" beside "late" of kind "alarm"/,
    )
    const lost: MeterRow = { key: "lost", label: "Lost", value: 1, kind: "alarm" }
    expect(() => render(<MeterRows label="Deliveries" rows={[...ROWS, lost]} />)).toThrow(
      /beside "late" of kind "alarm"/,
    )
  })
})
