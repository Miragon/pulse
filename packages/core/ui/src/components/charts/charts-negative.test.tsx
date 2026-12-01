// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { setFormatLocale } from "../../format/index.js"
import { BarChart } from "./BarChart.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { LineChart } from "./LineChart.js"
import { MeterRows } from "./MeterRows.js"
import { Sparkline } from "./Sparkline.js"

/**
 * A value below zero on every chart of the kit that takes one: it draws below a zero line in its
 * series' own slot (no colour of its own), bars grow from zero both ways, a line crosses zero and
 * the axis spans the data with zero among its ticks. A lower bound of a negative value draws to
 * its bound and keeps its words; an unknown value is a gap, never a 0, and a negative zero reads 0.
 * `MeterRows` shows parts of a whole, so a part below zero shows its figure and draws no share.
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
  setFormatLocale(undefined)
  width = 360
})

/** Every y a path reaches: its M and L points, its V ends and its arcs' ends. */
function ysOf(d: string): number[] {
  const ys: number[] = []
  for (const [, cmd, args] of d.matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const n = (args ?? "").trim().split(/\s+/).filter(Boolean).map(Number)
    if (cmd === "M" || cmd === "L") ys.push(n[1])
    if (cmd === "V") ys.push(n[0])
    if (cmd === "A") ys.push(n[6])
  }
  return ys
}

/** The value axis' zero line, the one hairline in the stronger stroke: its y. */
function zeroOf(container: HTMLElement): number {
  const zero = [...container.querySelectorAll("line:not([data-slot])")].filter((line) =>
    line.getAttribute("class")?.includes("stroke-muted-foreground"),
  )
  expect(zero).toHaveLength(1)
  return Number(zero[0]?.getAttribute("y1"))
}

const marks = (container: HTMLElement) => [
  ...container.querySelectorAll<SVGElement>('[data-slot="chart-mark"]'),
]
const ticks = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-slot="chart-value-axis"] text')].map((t) => ({
    label: t.textContent,
    y: Number(t.getAttribute("y")),
  }))
const cells = (name: string) =>
  within(screen.getByRole("table", { name }))
    .getAllByRole("cell")
    .map((c) => c.textContent)

const NET: ChartSeries[] = [{ key: "net", label: "Net change" }]
const net = (...values: ChartPoint["values"]["net"][]): ChartPoint[] =>
  values.map((value, i) => ({
    key: `d${String(i)}`,
    label: `Nov ${String(i + 1)}`,
    values: { net: value },
  }))

describe("a BarChart below zero", () => {
  const bars = (points: ChartPoint[]) =>
    render(<BarChart label="Net per day" categoryLabel="Day" series={NET} points={points} />)

  it("grows a bar from the zero line both ways in its series' slot, the zero line between them", () => {
    const { container } = bars(net(40, -25, 0))
    const zero = zeroOf(container)
    const drawn = marks(container)
    // A value of 0 draws no bar; the two others draw in the same slot and the same colour.
    expect(drawn.map((m) => m.dataset.series)).toEqual(["first", "first"])
    expect(new Set(drawn.map((m) => m.getAttribute("class"))).size).toBe(1)
    const [up, down] = drawn.map((m) => ysOf(m.getAttribute("d") ?? ""))
    // The hairline covers the pixel row around `zero`: neither bar covers it.
    expect(Math.max(...(up ?? []))).toBeLessThanOrEqual(zero - 0.5)
    expect(Math.min(...(up ?? []))).toBeLessThan(zero - 40)
    expect(Math.min(...(down ?? []))).toBeGreaterThanOrEqual(zero + 0.5)
    expect(Math.max(...(down ?? []))).toBeGreaterThan(zero + 20)
  })

  it("spans its axis over the data with zero among the ticks, the zero line on it", () => {
    const { container } = bars(net(40, -25))
    const labels = ticks(container)
    expect(labels.map((t) => t.label)).toEqual(["-50", "0", "50"])
    const zeroTick = labels.find((t) => t.label === "0")
    expect(zeroOf(container)).toBe(Math.round(zeroTick?.y ?? Number.NaN) + 0.5)
  })

  it("puts zero on the top tick when every value is below it", () => {
    const { container } = bars(net(-12, -30, -7))
    const labels = ticks(container)
    expect(labels.map((t) => t.label)).toEqual(["-30", "-20", "-10", "0"])
    expect(zeroOf(container)).toBe(Math.round(labels.at(-1)?.y ?? Number.NaN) + 0.5)
    for (const mark of marks(container)) {
      expect(Math.min(...ysOf(mark.getAttribute("d") ?? ""))).toBeGreaterThan(zeroOf(container))
    }
  })

  it("draws a lower bound of a negative value to its bound, an unknown value not at all", () => {
    const { container } = bars(net(-20, { atLeast: -20 }, null))
    const [exact, bound] = marks(container).map((m) => Math.max(...ysOf(m.getAttribute("d") ?? "")))
    expect(marks(container)).toHaveLength(2)
    expect(bound).toBe(exact)
    expect(cells("Net per day")).toEqual(["-20", "at least -20", "count unknown"])
  })

  it("draws a value near zero a pixel past the zero line at least, below it as above it", () => {
    // The axis -50 to 100 puts zero between two pixels, so a bar of 1 is under 1.5 px long.
    const { container } = bars(net(100, 1, -1))
    expect(ticks(container).map((t) => t.label)).toEqual(["-50", "0", "50", "100"])
    const zero = zeroOf(container)
    const [, up, down] = marks(container).map((m) => ysOf(m.getAttribute("d") ?? ""))
    // The zero line covers the row from zero - 0.5 to zero + 0.5: each bar reaches a pixel past it.
    expect(Math.min(...(up ?? []))).toBeLessThanOrEqual(zero - 1.5)
    expect(Math.max(...(down ?? []))).toBeGreaterThanOrEqual(zero + 1.5)
  })

  it("reads a negative zero as 0 in its table and its tooltip, alone and as a lower bound, and draws no bar for it", () => {
    const { container } = bars(net(-0, { atLeast: -0 }, 3))
    expect(marks(container)).toHaveLength(1)
    expect(cells("Net per day")).toEqual(["0", "at least 0", "3"])
    const plot = screen.getByRole("group", { name: "Net per day" })
    const tip = () => container.querySelector('[data-slot="chart-tooltip"]')?.textContent
    fireEvent.focus(plot)
    fireEvent.keyDown(plot, { key: "Home" })
    expect(tip()).toContain("Nov 1")
    expect(tip()).not.toContain("-")
    fireEvent.keyDown(plot, { key: "ArrowRight" })
    expect(tip()).toContain("≥ 0")
    expect(tip()).not.toContain("-")
  })

  it("says a negative figure in the tooltip as the table does", () => {
    const { container } = bars(net(3, { atLeast: -4 }))
    fireEvent.focus(screen.getByRole("group", { name: "Net per day" }))
    const tip = container.querySelector('[data-slot="chart-tooltip"]')
    expect(tip?.textContent).toContain("≥ -4")
  })
})

describe("a LineChart across zero", () => {
  const lines = (points: ChartPoint[], unit?: "duration") =>
    render(
      <LineChart
        label="Net per day"
        categoryLabel="Day"
        series={NET}
        points={points}
        unit={unit}
      />,
    )

  it("draws a point below zero under the zero line, in its series' slot", () => {
    const { container } = lines(net(10, -10, null, 5))
    const zero = zeroOf(container)
    const path = container.querySelector('[data-slot="chart-mark"] path')
    expect(path?.getAttribute("class")).toContain("stroke-chart-1")
    const [above, below, after] = ysOf(path?.getAttribute("d") ?? "")
    expect(above).toBeLessThan(zero)
    expect(below).toBeGreaterThan(zero)
    // The unknown point is a gap: the line starts again after it.
    expect(after).toBeLessThan(zero)
    expect(path?.getAttribute("d")?.match(/M/g)).toHaveLength(2)
  })

  it("keeps its crosshair apart from the zero line, which reads unbroken across the plot", () => {
    const { container } = lines(net(10, -10, 5))
    fireEvent.focus(screen.getByRole("group", { name: "Net per day" }))
    const zero = zeroOf(container)
    const crosshair = container.querySelector('[data-slot="chart-crosshair"]')
    expect(crosshair?.getAttribute("class")).toContain("stroke-muted-foreground")
    const ends = crosshairEnds(crosshair)
    // From the plot's top to its foot, broken around the zero line with 2 px of the surface.
    expect(ends.at(0)).toBe(10)
    expect(ends.at(-1)).toBe(170)
    for (const y of ends) expect(Math.abs(y - zero)).toBeGreaterThanOrEqual(2.5)
    expect(ends.filter((y) => y < zero).length % 2).toBe(0)
  })

  it("keeps its crosshair apart from a zero line at the foot too", () => {
    const { container } = lines(net(10, 4, 5))
    fireEvent.focus(screen.getByRole("group", { name: "Net per day" }))
    const zero = zeroOf(container)
    const ends = crosshairEnds(container.querySelector('[data-slot="chart-crosshair"]'))
    expect(Math.max(...ends)).toBeLessThanOrEqual(zero - 2.5)
  })

  it("writes a negative duration with its sign, never as no value", () => {
    setFormatLocale({ language: "en", locale: "en-US" })
    const { container } = lines(net(-90_000, 30_000, { atLeast: -1_000 }), "duration")
    expect(cells("Net per day")).toEqual(["-1m 30s", "30s", "at least -1s"])
    expect(ticks(container).map((t) => t.label)).toEqual(["-2m 0s", "-1m 0s", "0", "1m 0s"])
  })
})

/** The y of every end of the crosshair's strokes, top to bottom. */
function crosshairEnds(crosshair: Element | null): number[] {
  if (crosshair?.tagName.toLowerCase() === "line") {
    return [Number(crosshair.getAttribute("y1")), Number(crosshair.getAttribute("y2"))]
  }
  return ysOf(crosshair?.getAttribute("d") ?? "")
}

describe("a Sparkline below zero", () => {
  const spark = (...values: ChartPoint["values"]["net"][]) =>
    render(
      <Sparkline
        label="Net per day"
        categoryLabel="Day"
        points={values.map((value, i) => ({
          key: `d${String(i)}`,
          label: `Nov ${String(i)}`,
          value,
        }))}
      />,
    )

  it("draws a zero line where a value is below zero, the point under it", () => {
    width = 112
    const { container } = spark(5, -5, null, 3)
    const zero = zeroOf(container)
    const [above, below, after] = ysOf(
      container.querySelector('[data-slot="chart-mark"]')?.getAttribute("d") ?? "",
    )
    expect(above).toBeLessThan(zero)
    expect(below).toBeGreaterThan(zero)
    expect(after).toBeLessThan(zero)
    expect(cells("Net per day")).toEqual(["5", "-5", "count unknown", "3"])
  })

  it("keeps its look on counts: no zero line, the foot is zero", () => {
    width = 112
    const { container } = spark(5, 0, 3)
    expect(container.querySelectorAll("line")).toHaveLength(0)
    const ys = ysOf(container.querySelector('[data-slot="chart-mark"]')?.getAttribute("d") ?? "")
    expect(ys[1]).toBe(19)
  })
})

describe("MeterRows below zero", () => {
  const meters = (value: ChartPoint["values"]["net"], total?: number) =>
    render(
      <MeterRows
        label="Outcomes"
        total={total}
        rows={[
          { key: "approved", label: "Approved", value: 12 },
          { key: "refunded", label: "Refunded", value },
        ]}
      />,
    )
  const rowsOf = (container: HTMLElement) => [
    ...container.querySelectorAll<HTMLElement>('[data-slot="meter-row"]'),
  ]
  const fillOf = (row: HTMLElement | undefined) =>
    row?.querySelector<HTMLElement>('[data-slot="meter-fill"]')?.style.width

  it.each([
    ["a row below zero", -2, undefined, "-2"],
    ["a lower bound below zero", { atLeast: -1 }, undefined, "-1"],
    ["a whole below zero", 2, -3, "2"],
  ] as const)("draws %s as no part of a whole, on the page", (_, value, total, figure) => {
    const { container } = meters(value, total)
    const [approved, refunded] = rowsOf(container)
    // The figure stands as it is; no row says a share of a whole that has none.
    expect(refunded?.textContent).toContain(figure)
    expect(container.textContent).not.toContain("%")
    // The bars compare the rows at or above zero, the largest a full bar; a part below zero has none.
    expect(fillOf(approved)).toBe("100%")
    expect(fillOf(refunded)).toBe(total === undefined ? undefined : `${String((2 / 12) * 100)}%`)
  })

  it("reads a negative zero as 0, its share 0 %", () => {
    const { container } = meters(-0)
    const refunded = rowsOf(container)[1]
    expect(refunded?.textContent).toBe("Refunded000%")
    expect(fillOf(refunded)).toBeUndefined()
  })
})
