// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { formatNumber, setFormatLocale } from "../../format/index.js"
import type { ChartPoint, ChartReference } from "../../format/chart-types.js"
import { LocaleProvider } from "../../locale/locale-provider.js"
import { BarChart } from "./BarChart.js"
import { LineChart } from "./LineChart.js"
import { placeReferences } from "./reference-layout.js"
import type * as Layout from "./reference-layout.js"

/**
 * A chart places its references' words once for what they are laid out over
 * (`usePlacedReferences`), never on each step of the keys or the pointer through its points,
 * which changes none of it: on a year's points a placement took up to a millisecond a step. What
 * it is laid out over does change a placement: new data, a new width, other references, another
 * locale, a format locale set between two renders each place the words as a chart drawn with them
 * from the start does. The placement is counted by a spy on `placeReferences` that calls it
 * through.
 */

vi.mock("./reference-layout.js", async (importOriginal) => {
  const layout = await importOriginal<typeof Layout>()
  return { ...layout, placeReferences: vi.fn(layout.placeReferences) }
})

const placements = vi.mocked(placeReferences)
let width = 720
/** Reports a new width to every chart, as a browser's ResizeObserver does. */
const resized = new Set<() => void>()

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-US" })
  placements.mockClear()
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width, height: 0, left: 0, top: 0, right: width, bottom: 0, x: 0, y: 0 }) as DOMRect,
  )
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly report: () => void) {}
      observe() {
        resized.add(this.report)
      }
      disconnect() {
        resized.delete(this.report)
      }
    },
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setFormatLocale(undefined)
  width = 720
})

const CHARTS = [
  ["BarChart", BarChart],
  ["LineChart", LineChart],
] as const
type Chart = (typeof CHARTS)[number][1]

const pointsOf = (values: readonly number[]): ChartPoint[] =>
  values.map((v, i) => ({ key: `d${String(i)}`, label: `Day ${String(i + 1)}`, values: { v } }))
/** A year of days around the target, so the words keep clear of a line or bars that cross it. */
const YEAR = pointsOf(
  Array.from({ length: 365 }, (_, i) => 300 + Math.round(200 * Math.sin(i / 9))),
)
const TARGET: ChartReference[] = [{ value: 400, label: "Target" }]
/** One series for every render, as a page keeps its props: only what a test changes changes. */
const ORDERS = [{ key: "v", label: "Orders" }]

const chart = (Chart: Chart, points: ChartPoint[], references = TARGET, locale = "en") => (
  <LocaleProvider locale={locale}>
    <Chart
      label="Orders per day"
      categoryLabel="Day"
      series={ORDERS}
      points={points}
      references={references}
    />
  </LocaleProvider>
)

/** Where a chart draws its references: each line's path, and its words, their place and anchor. */
const placementOf = (container: ParentNode) => ({
  lines: [...container.querySelectorAll('[data-slot="chart-reference"]')].map((line) =>
    line.getAttribute("d"),
  ),
  words: [...container.querySelectorAll('[data-slot="chart-reference-label"]')].map((words) => [
    words.textContent,
    words.getAttribute("x"),
    words.getAttribute("y"),
    words.getAttribute("text-anchor"),
  ]),
})

/** The words of a chart's references, as it draws them. */
const wordsOf = (container: ParentNode) => placementOf(container).words.map(([text]) => text)

/** The placement a chart drawn with `element` from the start makes. */
function freshPlacement(element: ReactElement) {
  const { container, unmount } = render(element)
  const placed = placementOf(container)
  unmount()
  return placed
}

describe("a chart's reference placement", () => {
  it.each(CHARTS)("%s places its words once for a walk of the keys through a year", (_, Chart) => {
    const { container } = render(chart(Chart, YEAR))
    const placed = placementOf(container)
    expect(placed.words).toHaveLength(1)
    const before = placements.mock.calls.length
    const plot = screen.getByRole("group", { name: "Orders per day" })
    act(() => {
      fireEvent.focus(plot)
    })
    const shown = () => container.querySelector('[data-slot="chart-tooltip"]')?.textContent
    expect(shown()).toContain("Day 365")
    for (let step = 0; step < 5; step += 1) fireEvent.keyDown(plot, { key: "ArrowLeft" })
    expect(shown()).toContain("Day 360")
    fireEvent.keyDown(plot, { key: "Home" })
    expect(shown()).toContain("Day 1")
    expect(placements.mock.calls.length - before).toBe(0)
    expect(placementOf(container)).toEqual(placed)
  })

  it("places a stacked BarChart's words once for a walk of the keys through a year", () => {
    // The page's stack, as it keeps it: its parts and their whole are built once for its points.
    const series = [
      { key: "completed", label: "Completed" },
      { key: "cancelled", label: "Cancelled" },
    ]
    const stack = { label: "Ended" }
    const days = YEAR.map((day, i) => ({
      ...day,
      values: { completed: 200 + (i % 60), cancelled: 40 + (i % 7) },
    }))
    const { container } = render(
      <BarChart
        label="Ended per day"
        categoryLabel="Day"
        series={series}
        points={days}
        stack={stack}
        references={TARGET}
      />,
    )
    const placed = placementOf(container)
    expect(placed.words).toHaveLength(1)
    const before = placements.mock.calls.length
    const plot = screen.getByRole("group", { name: "Ended per day" })
    act(() => {
      fireEvent.focus(plot)
    })
    for (let step = 0; step < 5; step += 1) fireEvent.keyDown(plot, { key: "ArrowLeft" })
    expect(container.querySelector('[data-slot="chart-tooltip"]')?.textContent).toContain("Day 360")
    expect(placements.mock.calls.length - before).toBe(0)
    expect(placementOf(container)).toEqual(placed)
  })

  it.each(CHARTS)("%s places them anew for new data on the same axis", (_, Chart) => {
    // The days past the target come first, then last: the axis stays, the words move.
    const early = pointsOf([700, 650, 300, 280, 320, 290, 310])
    const late = pointsOf([310, 290, 320, 280, 300, 650, 700])
    const { container, rerender } = render(chart(Chart, early))
    const first = placementOf(container)
    rerender(chart(Chart, late))
    const placed = placementOf(container)
    expect(placed).not.toEqual(first)
    expect(placed).toEqual(freshPlacement(chart(Chart, late)))
  })

  it.each(CHARTS)("%s places them anew at a new width", (_, Chart) => {
    const { container } = render(chart(Chart, YEAR))
    const first = placementOf(container)
    width = 360
    act(() => resized.forEach((report) => report()))
    const placed = placementOf(container)
    expect(placed).not.toEqual(first)
    expect(placed).toEqual(freshPlacement(chart(Chart, YEAR)))
  })

  it.each(CHARTS)("%s places them anew for other references and another locale", (_, Chart) => {
    const { container, rerender } = render(chart(Chart, YEAR))
    // Other words on the same row: the scale stays, the words change.
    const goal = [{ value: 400, label: "Goal" }]
    rerender(chart(Chart, YEAR, goal))
    expect(wordsOf(container)).toEqual(["Goal: 400"])
    expect(placementOf(container)).toEqual(freshPlacement(chart(Chart, YEAR, goal)))
    const limit = [{ value: 1500, label: "Limit" }]
    rerender(chart(Chart, YEAR, limit))
    expect(placementOf(container)).toEqual(freshPlacement(chart(Chart, YEAR, limit)))
    expect(wordsOf(container)).toEqual(["Limit: 1,500"])
    rerender(chart(Chart, YEAR, limit, "de"))
    expect(wordsOf(container)).toEqual(["Limit: 1.500"])
    expect(placementOf(container)).toEqual(freshPlacement(chart(Chart, YEAR, limit, "de")))
  })

  it.each(CHARTS)("%s writes its words anew in a format locale set between renders", (_, Chart) => {
    // A number of the page's own follows the format locale, which no prop of the chart carries;
    // German and Austrian euros take the same characters, so the axis keeps its width.
    const euros = { style: "currency", currency: "EUR" } as const
    const unit = { number: euros }
    const sales = pointsOf([1200, 1800, 900, 1400, 2100])
    const limit = [{ value: 1500, label: "Limit" }]
    const page = () => (
      <Chart
        label="Sales"
        categoryLabel="Day"
        series={ORDERS}
        points={sales}
        unit={unit}
        references={limit}
      />
    )
    setFormatLocale({ language: "de", locale: "de-DE" })
    const { container, rerender } = render(page())
    const german = wordsOf(container)
    expect(german).toEqual([`Limit: ${formatNumber(1500, euros)}`])
    setFormatLocale({ language: "de", locale: "de-AT" })
    rerender(page())
    expect(wordsOf(container)).toEqual([`Limit: ${formatNumber(1500, euros)}`])
    expect(wordsOf(container)).not.toEqual(german)
    expect(placementOf(container)).toEqual(freshPlacement(page()))
  })
})
