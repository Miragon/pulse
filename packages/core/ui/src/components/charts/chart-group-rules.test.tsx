// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { UI_MESSAGES } from "../../locale/ui-messages.js"
import { SectionState, type SectionStateValue } from "../SectionState.js"
import { BarChart, type BarChartProps } from "./BarChart.js"
import { ChartGroup } from "./ChartGroup.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { LineChart } from "./LineChart.js"
import { CHART_RENDER_CASES } from "../../render-cases-charts.js"

/**
 * A chart's `domain`, and the rules every chart keeps in a `ChartGroup`: a chart sets the group's
 * axes only once it draws (its section read, never while it reads or after it failed), each draws
 * at the group's height, and references, values below zero, stacks and units keep their rules
 * there, each refusal failing its own section alone. happy-dom lays nothing out, so each test sets
 * the width the container measures.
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
const heightOf = (name: string) => chartOf(name).querySelector("svg")?.getAttribute("height")

const bars = (label: string, values: readonly unknown[], props: Partial<BarChartProps> = {}) => (
  <BarChart label={label} categoryLabel="Day" series={ORDERS} points={days(values)} {...props} />
)

/** A chart in its own section, as a page that reads each chart apart holds it. */
function Section({
  name,
  state,
  children,
}: {
  name: string
  state: SectionStateValue<readonly unknown[]>
  children: (values: readonly unknown[]) => ReactNode
}) {
  return (
    <section aria-label={name}>
      <SectionState state={state} onRetry={() => undefined}>
        {children}
      </SectionState>
    </section>
  )
}

describe("a chart's domain", () => {
  it("takes the axis to the domain at least", () => {
    render(bars("Share", [40, 12], { domain: { max: 100 } }))
    expect(ticksOf("Share")).toEqual(["0", "50", "100"])
  })

  it("widens past the domain for a value beyond it, never cut off", () => {
    render(bars("Orders", [130, -20], { domain: { max: 100, min: -10 } }))
    expect(ticksOf("Orders")).toEqual(["-50", "0", "50", "100", "150"])
  })

  it("holds on a line chart too, in its unit", () => {
    render(
      <LineChart
        label="Share of late orders"
        categoryLabel="Day"
        unit="percent"
        series={ORDERS}
        points={days([3.7, 5])}
        domain={{ max: 100 }}
      />,
    )
    expect(ticksOf("Share of late orders")).toEqual(["0%", "50%", "100%"])
  })

  it("refuses a domain above zero at its foot, which fails its section alone", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    render(
      <main>
        <Section name="Cut" state={{ data: [40] }}>
          {(values) => bars("Cut", values, { domain: { max: 100, min: 20 } })}
        </Section>
        <Section name="Whole" state={{ data: [40] }}>
          {(values) => bars("Whole", values)}
        </Section>
      </main>,
    )
    const failed = screen.getByRole("region", { name: "Cut" })
    expect(failed.textContent).toContain(UI_MESSAGES.en.sectionState.renderFailed)
    expect(failed.querySelector("table")).toBeNull()
    expect(screen.getByRole("table", { name: "Whole" })).toBeDefined()
  })
})

describe("a chart in a ChartGroup", () => {
  it("sets the group's axes once its section has read, never while it reads", () => {
    const group = (south: SectionStateValue<readonly unknown[]>) => (
      <ChartGroup label="Orders per region">
        <Section name="North" state={{ data: [40, 30] }}>
          {(values) => bars("North", values)}
        </Section>
        <Section name="South" state={south}>
          {(values) => bars("South", values)}
        </Section>
      </ChartGroup>
    )
    const { rerender } = render(group({ loading: true }))
    expect(ticksOf("North")).toEqual(["0", "20", "40"])
    rerender(group({ data: [130, 20] }))
    expect(ticksOf("North")).toEqual(["0", "50", "100", "150"])
    // A read that fails keeps its data on screen, and the chart drawn with it still counts.
    rerender(group({ data: [130, 20], error: { title: "Not read", permanent: true } }))
    expect(ticksOf("North")).toEqual(["0", "50", "100", "150"])
  })

  it("sets nothing from a section that failed before it ever read", () => {
    render(
      <ChartGroup label="Orders per region">
        <Section name="North" state={{ data: [40, 30] }}>
          {(values) => bars("North", values)}
        </Section>
        <Section name="South" state={{ error: { title: "Not read", permanent: true } }}>
          {(values) => bars("South", values)}
        </Section>
      </ChartGroup>,
    )
    expect(ticksOf("North")).toEqual(["0", "20", "40"])
  })

  it("draws at the group's height, which a chart's own may repeat", () => {
    render(
      <ChartGroup label="Orders per region" height={200}>
        {bars("North", [40])}
        {bars("South", [20], { height: 200 })}
      </ChartGroup>,
    )
    // The room above the plot (10 px), the plot, the point axis (24 px).
    expect(heightOf("North")).toBe("234")
    expect(heightOf("South")).toBe("234")
  })

  it("fails its section alone where it names another height, the others drawn", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    render(
      <ChartGroup label="Orders per region">
        <Section name="North" state={{ data: [40] }}>
          {(values) => bars("North", values, { height: 240 })}
        </Section>
        <Section name="South" state={{ data: [20] }}>
          {(values) => bars("South", values)}
        </Section>
      </ChartGroup>,
    )
    const failed = screen.getByRole("region", { name: "North" })
    expect(failed.textContent).toContain(UI_MESSAGES.en.sectionState.renderFailed)
    expect(ticksOf("South")).toEqual(["0", "10", "20"])
  })

  it("spans a reference and a domain of any chart of its unit", () => {
    const { rerender } = render(
      <ChartGroup label="Orders per region">
        {bars("North", [40], { references: [{ value: 500, label: "Target" }] })}
        {bars("South", [20])}
      </ChartGroup>,
    )
    expect(ticksOf("South")).toEqual(["0", "200", "400", "600"])
    rerender(
      <ChartGroup label="Orders per region">
        {bars("North", [40], { domain: { max: 0, min: -300 } })}
        {bars("South", [20])}
      </ChartGroup>,
    )
    expect(ticksOf("South")).toEqual(["-400", "-200", "0", "200"])
  })

  it("spans a stack's wholes, and the stack keeps its rules", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const parts: ChartSeries[] = [
      { key: "completed", label: "Completed" },
      { key: "cancelled", label: "Cancelled" },
    ]
    const ended = (unit?: BarChartProps["unit"]) => (
      <BarChart
        label="Ended"
        categoryLabel="Day"
        series={parts}
        points={[{ key: "d0", label: "Nov 20", values: { completed: 60, cancelled: 50 } }]}
        stack={{ label: "Ended" }}
        unit={unit}
      />
    )
    render(
      <ChartGroup label="Instances">
        {ended()}
        {bars("Started", [30])}
      </ChartGroup>,
    )
    // 60 and 50 make 110: the whole sets the shared axis, never the largest part.
    expect(ticksOf("Started")).toEqual(["0", "50", "100", "150"])
    cleanup()
    render(
      <ChartGroup label="Instances">
        <Section name="Ended" state={{ data: [] }}>
          {() => ended("duration")}
        </Section>
      </ChartGroup>,
    )
    expect(screen.getByRole("region", { name: "Ended" }).textContent).toContain(
      UI_MESSAGES.en.sectionState.renderFailed,
    )
  })

  it("keeps its legend: two series named, one in none", () => {
    render(
      <ChartGroup label="Orders">
        <BarChart
          label="Both"
          categoryLabel="Day"
          series={[...ORDERS, { key: "returns", label: "Returns" }]}
          points={days([4, 5])}
        />
        {bars("One", [4, 5])}
      </ChartGroup>,
    )
    expect(chartOf("Both").querySelector('[data-slot="chart-legend"]')?.textContent).toBe(
      "OrdersReturns",
    )
    expect(chartOf("One").querySelector('[data-slot="chart-legend"]')).toBeNull()
  })
})

describe("the kit's render case of a group", () => {
  it("draws two regions on one axis and the revenue in euros on its own", () => {
    const group = CHART_RENDER_CASES.find((renderCase) => renderCase.name === "ChartGroup")
    render(<>{group?.render()}</>)
    expect(screen.getByRole("group", { name: "RC:ChartGroup" })).toBeDefined()
    expect(ticksOf("North")).toEqual(ticksOf("South"))
    expect(ticksOf("North")).toEqual(["-100", "0", "100", "200"])
    expect(ticksOf("Revenue")).toEqual(["-€50", "€0", "€50"])
  })
})
