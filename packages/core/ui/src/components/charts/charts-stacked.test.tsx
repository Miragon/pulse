// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import { SectionState } from "../SectionState.js"
import { BarChart, type BarChartProps } from "./BarChart.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { LineChart } from "./LineChart.js"
import { CHART_RENDER_CASES } from "../../render-cases-charts.js"

/**
 * A `BarChart` that stacks its series on the ramp as the parts of one whole the page names: one
 * bar a point, the parts in their slots, an incident series a bar of its own beside the stack,
 * the axis over the wholes, and the tooltip and the table naming each part and the whole, exact,
 * at least or unknown. What it cannot draw honestly it refuses, which fails its section alone.
 * happy-dom lays nothing out, so each test sets the width the container measures.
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

const SERIES: ChartSeries[] = [
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "incidents", label: "Open incidents", kind: "incident" },
]

/** Exact, a lower bound, an unknown part, and a day without incidents. */
const DAYS: ChartPoint[] = [
  { key: "d1", label: "Nov 22", values: { completed: 60, cancelled: 50, incidents: 2 } },
  { key: "d2", label: "Nov 23", values: { completed: { atLeast: 2000 }, cancelled: 50 } },
  { key: "d3", label: "Nov 24", values: { completed: 40, cancelled: null, incidents: 1 } },
]

const LABEL = "Ended per day"
const plot = () => screen.getByRole("group", { name: LABEL })
const marks = (container: HTMLElement) => [
  ...container.querySelectorAll<SVGElement>('[data-slot="chart-mark"]'),
]
const ticks = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="chart-value-axis"] text')].map((t) => t.textContent)
const tipRows = (container: HTMLElement) =>
  within(container.querySelector<HTMLElement>('[data-slot="chart-tooltip"]') ?? container)
    .getAllByRole("listitem", { hidden: true })
    .map((li) => li.textContent)

function stacked(props: Partial<BarChartProps> = {}) {
  return render(
    <BarChart
      label={LABEL}
      categoryLabel="Day"
      series={SERIES}
      points={DAYS.slice(0, 1)}
      stack={{ label: "Ended" }}
      {...props}
    />,
  )
}

describe("a stacked BarChart", () => {
  it("draws one stack a point, the parts in their slots, the incident bar beside it", () => {
    const { container } = stacked()
    const drawn = marks(container)
    expect(drawn.map((m) => m.dataset.series)).toEqual(["first", "second", "incident"])
    expect(drawn.map((m) => m.getAttribute("class"))).toEqual([
      "fill-chart-1 forced-colors:fill-[CanvasText]",
      // Hollow under forced colours, inside the stack too.
      "fill-chart-2 forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText]",
      "fill-danger forced-colors:fill-[Highlight]",
    ])
    const [first, second] = drawn.map((m) => m.getAttribute("d") ?? "")
    const startOf = (d: string) =>
      d
        .match(/^M([\d.]+) ([\d.]+)/)
        ?.slice(1)
        .map(Number) ?? []
    // The second part starts where the first does along the axis, above it with the gap between.
    expect(startOf(second)[0]).toBe(startOf(first)[0])
    expect(startOf(second)[1]).toBeLessThan(startOf(first)[1] ?? 0)
  })

  it("spans its axis over the wholes, never only the largest part", () => {
    const { container } = stacked()
    // 60 and 50 make 110; unstacked the axis would end at 60.
    expect(ticks(container)).toEqual(["0", "50", "100", "150"])
  })

  it("keeps the legend's meaning: each series, the whole in none", () => {
    const { container } = stacked()
    const legend = container.querySelector('[data-slot="chart-legend"]')
    expect(legend?.textContent).toBe("CompletedCancelledOpen incidents")
  })

  it("names each part and the whole in the tooltip, exact, at least or unknown", () => {
    const { container } = stacked({ points: DAYS })
    fireEvent.focus(plot())
    expect(tipRows(container)).toEqual(["40Completed", "—Cancelled", "—Ended", "1Open incidents"])
    fireEvent.keyDown(plot(), { key: "ArrowLeft" })
    expect(tipRows(container)).toEqual([
      "≥\u00a02,000Completed",
      "50Cancelled",
      "≥\u00a02,050Ended",
      "—Open incidents",
    ])
    fireEvent.keyDown(plot(), { key: "Home" })
    expect(tipRows(container)).toEqual([
      "60Completed",
      "50Cancelled",
      "110Ended",
      "2Open incidents",
    ])
    // The whole's line keeps a key's room, an empty mark: the figures stand in line.
    const keys = container.querySelectorAll('[data-slot="chart-tooltip"] li > svg')
    expect([...keys].map((key) => key.childElementCount)).toEqual([1, 1, 0, 1])
  })

  it("draws no stack where a part is unknown, the incident bar beside it still", () => {
    const { container } = stacked({ points: DAYS.slice(2) })
    expect(marks(container).map((m) => m.dataset.series)).toEqual(["incident"])
  })

  it("reads as its table: each part, the whole after them, the incidents, in words", () => {
    render(
      <LocaleProvider locale="de">
        <BarChart
          label="Beendet pro Tag"
          categoryLabel="Tag"
          series={[
            { key: "completed", label: "Abgeschlossen" },
            { key: "cancelled", label: "Abgebrochen" },
            { key: "incidents", label: "Offene Incidents", kind: "incident" },
          ]}
          points={DAYS}
          stack={{ label: "Beendet" }}
        />
      </LocaleProvider>,
    )
    const table = screen.getByRole("table", { name: "Beendet pro Tag" })
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Tag", "Abgeschlossen", "Abgebrochen", "Beendet", "Offene Incidents"])
    const rows = within(table).getAllByRole("row").slice(1)
    expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([
      ["Nov 22", "60", "50", "110", "2"],
      ["Nov 23", "mindestens 2.000", "50", "mindestens 2.050", "Anzahl unbekannt"],
      ["Nov 24", "40", "Anzahl unbekannt", "Anzahl unbekannt", "1"],
    ])
  })

  it("draws a reference over the stack, its words on the plot and its row in the table", () => {
    const { container } = stacked({ references: [{ value: 80, label: "Target" }] })
    const words = container.querySelector('[data-slot="chart-reference-label"]')
    expect(words?.textContent).toBe("Target: 80")
    expect(screen.getByRole("table", { name: LABEL }).querySelector("tfoot")?.textContent).toBe(
      "Target: 80",
    )
  })
})

describe("a stack it cannot draw honestly", () => {
  beforeEach(() => {
    // React reports every error a boundary catches on the console: expected here.
    vi.spyOn(console, "error").mockImplementation(() => undefined)
  })

  it.each([
    ["a duration", { unit: "duration" }, /stacks counts only, never the unit "duration"/],
    [
      "a part below zero",
      { points: [{ key: "d1", label: "Nov 22", values: { completed: 4, cancelled: -3 } }] },
      /never -3 \(the series "cancelled" at the point "d1"\)/,
    ],
    ["no whole's name", { stack: {} as never }, /stack is \{ label \}.*never \{\}/],
  ] as const)("refuses %s with a RangeError", (_, props, message) => {
    expect(() => stacked(props as Partial<BarChartProps>)).toThrow(message)
  })

  it("fails its section alone, its words the kit's, the next section drawn", () => {
    const section = (name: string, props: Partial<BarChartProps>) => (
      <section aria-label={name}>
        <SectionState state={{ data: DAYS }} onRetry={() => undefined}>
          {(points) => (
            <BarChart
              label={name}
              categoryLabel="Day"
              series={SERIES}
              points={points}
              stack={{ label: "Ended" }}
              {...props}
            />
          )}
        </SectionState>
      </section>
    )
    render(
      <main>
        {section("Durations", { unit: "duration" })}
        {section("Counts", {})}
      </main>,
    )
    const failed = screen.getByRole("region", { name: "Durations" })
    expect(failed.textContent).toContain(UI_MESSAGES.en.sectionState.renderFailed)
    expect(failed.querySelector("table")).toBeNull()
    expect(screen.getByRole("table", { name: "Counts" })).toBeDefined()
  })
})

describe("a LineChart", () => {
  it("stacks nothing, whatever a page without types passes", () => {
    render(
      <LineChart
        label="Lines"
        categoryLabel="Day"
        series={SERIES}
        points={DAYS}
        // @ts-expect-error A line chart takes no stack: stacked parts of one whole are bars.
        stack={{ label: "Ended" }}
      />,
    )
    const heads = within(screen.getByRole("table", { name: "Lines" })).getAllByRole("columnheader")
    expect(heads.map((h) => h.textContent)).toEqual([
      "Day",
      "Completed",
      "Cancelled",
      "Open incidents",
    ])
  })
})

describe("the kit's render case of a stack", () => {
  it("stacks disjoint parts: completed and cancelled make up the ended, the incidents beside", () => {
    const stack = CHART_RENDER_CASES.find((renderCase) => renderCase.name === "BarChart stacked")
    render(<>{stack?.render()}</>)
    const table = screen.getByRole("table", { name: "RC:BarChartStacked" })
    const heads = within(table).getAllByRole("columnheader")
    expect(heads.map((h) => h.textContent)).toEqual([
      "Day",
      "Completed",
      "Cancelled",
      "Ended",
      "Incidents",
    ])
  })
})
