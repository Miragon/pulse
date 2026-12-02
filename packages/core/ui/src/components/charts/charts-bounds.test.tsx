// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { BarChart, type BarChartProps } from "./BarChart.js"
import { LineChart } from "./LineChart.js"
import { BOUND_CUT_FILL, BOUND_FILL, BOUND_MARK, BOUND_ON_MARK } from "./chart-series.js"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { textWidth } from "./chart-layout.js"
import { overlap } from "./reference-layout.js"

/**
 * A lower bound (`{ atLeast }`) shows on a bar or line chart's plot: an arrow up from where its
 * bound is drawn, 2 px above a bar's end (inside a bar that hangs below zero where the bar holds
 * it, cut out of a filled bar in the surface, else under its end), above a stack whose whole
 * is one, above a line's point over every line and under its dot, filled in the foreground on a
 * ground of the surface, never over an exact or an unknown value. The axis still spans the bound,
 * and the tooltip and the table still write it `≥` and "at least". The paint in each mode is
 * `browser-chart-bounds.test.ts`'s; happy-dom lays nothing out, so each test sets the width the
 * container measures.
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

const LABEL = "Instances per day"
/** The no-break space the kit writes after `≥`. */
const NBSP = " "
const SERIES: ChartSeries[] = [
  { key: "started", label: "Started" },
  { key: "ended", label: "Ended" },
  { key: "incidents", label: "Open incidents", kind: "incident" },
]
const point = (i: number, values: ChartPoint["values"]): ChartPoint => ({
  key: `d${String(i)}`,
  label: `Nov ${String(20 + i)}`,
  values,
})

/** Every y a path reaches: its M and L points, its V ends and its arcs' ends. */
function ysOf(d: string | null): number[] {
  const ys: number[] = []
  for (const [, cmd, args] of (d ?? "").matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const n = (args ?? "").trim().split(/\s+/).filter(Boolean).map(Number)
    if (cmd === "M" || cmd === "L") ys.push(n[1] ?? Number.NaN)
    if (cmd === "V") ys.push(n[0] ?? Number.NaN)
    if (cmd === "A") ys.push(n[6] ?? Number.NaN)
  }
  return ys
}

/** Every x a path reaches: its M, L and H points and its arcs' ends. */
function xsOf(d: string | null): number[] {
  const xs: number[] = []
  for (const [, cmd, args] of (d ?? "").matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const n = (args ?? "").trim().split(/\s+/).filter(Boolean).map(Number)
    if (cmd === "M" || cmd === "L" || cmd === "H") xs.push(n[0] ?? Number.NaN)
    if (cmd === "A") xs.push(n[5] ?? Number.NaN)
  }
  return xs
}

/** An arrow's stem middle, foot and tip, from its outline. */
function arrowOf(path: Element) {
  const d = path.getAttribute("d")
  const xs = xsOf(d)
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    foot: Math.max(...ysOf(d)),
    tip: Math.min(...ysOf(d)),
  }
}

const arrows = (root: Element) => [...root.querySelectorAll('[data-slot="chart-bound"]')]
const marks = (root: Element) => [...root.querySelectorAll('[data-slot="chart-mark"]')]
/** A bar's middle and its end away from the zero line (its top above zero). */
const barOf = (mark: Element) => {
  const d = mark.getAttribute("d")
  const xs = xsOf(d)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, top: Math.min(...ysOf(d)) }
}
const zeroOf = (container: HTMLElement) =>
  Number(
    [...container.querySelectorAll('[data-slot="chart-value-axis"] > g')]
      .find((g) => g.querySelector("text")?.textContent === "0")
      ?.querySelector("line")
      ?.getAttribute("y1"),
  )
const cells = () =>
  within(screen.getByRole("table", { name: LABEL }))
    .getAllByRole("cell")
    .map((c) => c.textContent)

const bars = (props: Partial<BarChartProps>) =>
  render(<BarChart label={LABEL} categoryLabel="Day" series={SERIES} points={[]} {...props} />)

describe("a lower bound on a BarChart", () => {
  const POINTS = [
    point(0, { started: 120, ended: { atLeast: 180 }, incidents: 2 }),
    point(1, { started: { atLeast: 0 }, ended: 40, incidents: { atLeast: 3 } }),
    point(2, { started: null, ended: 50 }),
  ]

  it("draws an arrow up 2 px above each lower bound's bar, none over an exact or unknown one", () => {
    const { container } = bars({ points: POINTS })
    const drawn = arrows(container)
    expect(drawn).toHaveLength(3)
    for (const arrow of drawn) {
      expect(arrow.tagName.toLowerCase()).toBe("path")
      expect(arrow.getAttribute("fill")).toBe(BOUND_FILL)
      expect(arrow.getAttribute("paint-order")).toBe("stroke")
      // Round joins keep the ground 1 px around the head's corners, as its box says.
      expect(arrow.getAttribute("stroke-linejoin")).toBe("round")
      expect(arrow.getAttribute("class")).toBe(BOUND_MARK)
    }
    const [ended, , incidents] = drawn.map(arrowOf)
    // The bars in drawing order: point 0's three, point 1's ended and incidents, point 2's ended.
    const [, endedBar, , , incidentBar] = marks(container).map(barOf)
    expect(ended?.x).toBe(Math.round(endedBar?.x ?? 0))
    expect(ended?.foot).toBe(Math.floor(endedBar?.top ?? 0) - 2)
    expect(incidents?.x).toBe(Math.round(incidentBar?.x ?? 0))
    expect(incidents?.foot).toBe(Math.floor(incidentBar?.top ?? 0) - 2)
  })

  it("stands a lower bound of 0, which draws no bar, on the zero line", () => {
    const { container } = bars({ points: POINTS })
    const [, zero] = arrows(container).map(arrowOf)
    // The zero line's hairline covers the row from its y - 0.5: the arrow's foot 2 px above it.
    expect(zero?.foot).toBe(zeroOf(container) - 0.5 - 2)
  })

  it("draws its arrows over the bars, and keeps the axis over the bound", () => {
    const { container } = bars({ points: POINTS })
    const svg = container.querySelector('[role="group"] svg')
    const order = [...(svg?.querySelectorAll("[data-slot]") ?? [])].map((n) =>
      n.getAttribute("data-slot"),
    )
    expect(order.lastIndexOf("chart-mark")).toBeLessThan(order.indexOf("chart-bound"))
    const ticks = [...container.querySelectorAll('[data-slot="chart-value-axis"] text')]
    expect(Number(ticks.at(-1)?.textContent)).toBeGreaterThanOrEqual(180)
  })

  it("still writes the bound as at least in the table and ≥ in the tooltip", () => {
    const { container } = bars({ points: POINTS })
    expect(cells()).toEqual(
      ["120", "at least 180", "2", "at least 0", "40", "at least 3"].concat([
        "count unknown",
        "50",
        "count unknown",
      ]),
    )
    fireEvent.focus(screen.getByRole("group", { name: LABEL }))
    fireEvent.keyDown(screen.getByRole("group", { name: LABEL }), { key: "Home" })
    expect(container.querySelector('[data-slot="chart-tooltip"]')?.textContent).toContain(
      `≥${NBSP}180`,
    )
  })

  it("keeps the arrow of a bound at the axis' top inside the drawing", () => {
    const { container } = bars({ points: [point(0, { started: { atLeast: 200 }, ended: 50 })] })
    const [arrow] = arrows(container).map(arrowOf)
    expect(arrow?.tip).toBeGreaterThanOrEqual(0)
  })

  it("stands a negative bound's arrow inside its bar, over its end: the value may lie nearer zero", () => {
    const net = [{ key: "net", label: "Net change" }]
    const points = [point(0, { net: 40 }), point(1, { net: { atLeast: -30 } })]
    const { container } = bars({ series: net, points })
    const [arrow] = arrows(container).map(arrowOf)
    const end = Math.max(...ysOf(marks(container)[1]?.getAttribute("d") ?? null))
    expect(arrow?.foot).toBe(Math.floor(end) - 2)
    expect(arrow?.tip).toBeGreaterThan(zeroOf(container))
  })

  it("stands a short bar's arrow below zero under its end, clear of the zero line", () => {
    // Without the room check the -1's arrow stood over the zero line, its ground across the line.
    const net = [{ key: "net", label: "Net change" }]
    const values = [40, -40, { atLeast: -1 }, { atLeast: 0 }]
    const { container } = bars({ series: net, points: values.map((v, i) => point(i, { net: v })) })
    const [short, zero] = arrows(container).map(arrowOf)
    const end = Math.max(...ysOf(marks(container)[2]?.getAttribute("d") ?? null))
    const line = zeroOf(container) + 0.5
    expect(short?.tip).toBe(Math.ceil(end) + 2)
    expect((short?.tip ?? 0) - 1).toBeGreaterThan(line)
    expect(zero?.foot).toBe(line - 1 - 2)
  })

  it("stands the arrows below zero by their bars' width, room kept only where one needs it", () => {
    // A month on a phone: bars 7.5 px wide draw no arrow, which overhung them into a neighbour,
    // and keep no room under the plot, which rose 11 px for an arrow under the -40's end.
    const net = [{ key: "net", label: "Net change" }]
    const days = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        point(i, { net: i % 7 === 3 ? { atLeast: i === 10 ? -40 : -24 } : [12, -8, 20, 6][i % 4] }),
      )
    for (const [n, w, wide, classes, lowest] of [
      [30, 312, 7.5, [], 170.5],
      // Twenty days: bars 11.2 px wide take their arrows under their ends, the -40's past the foot.
      [20, 312, 11.2, Array(3).fill(BOUND_MARK), 159.5],
      [30, 1176, 24, Array(4).fill(BOUND_ON_MARK), 170.5],
    ] as const) {
      width = w
      const { container } = bars({ series: net, points: days(n) })
      const bar = marks(container)[0]?.getAttribute("d") ?? null
      expect(Math.max(...xsOf(bar)) - Math.min(...xsOf(bar))).toBeCloseTo(wide, 1)
      const drawn = arrows(container)
      expect(drawn.map((arrow) => arrow.getAttribute("class"))).toEqual(classes)
      for (const arrow of drawn.map(arrowOf)) {
        const mark = marks(container).find((m) => Math.abs(barOf(m).x - arrow.x) <= 0.5)
        const xs = xsOf(mark?.getAttribute("d") ?? null)
        const end = Math.max(...ysOf(mark?.getAttribute("d") ?? null))
        // Inside its bar's edges with its ground, under its end or cut out over it.
        expect(arrow.x - 5).toBeGreaterThanOrEqual(Math.min(...xs))
        expect(arrow.x + 5).toBeLessThanOrEqual(Math.max(...xs))
        if (n === 20) expect(arrow.tip).toBe(Math.ceil(end) + 2)
        else expect(arrow.foot).toBe(Math.floor(end) - 2)
        // Its ground above the plot's foot, 24 px over the drawing's bottom: the point labels.
        expect(arrow.foot + 1).toBeLessThanOrEqual(194 - 24)
      }
      const line = container.querySelector('[data-slot="chart-value-axis"] line')
      expect(Number(line?.getAttribute("y1")), `${String(n)} at ${String(w)}`).toBe(lowest)
      cleanup()
    }
  })

  it("cuts the arrow inside a filled bar below zero out of it in the surface", () => {
    // The first series and incidents fill under forced colours, the second is the canvas there.
    const points = [
      point(0, { started: 40, ended: 30, incidents: 5 }),
      point(1, { started: { atLeast: -30 }, ended: { atLeast: -30 }, incidents: { atLeast: -30 } }),
    ]
    const { container } = bars({ points })
    const classes = arrows(container).map((arrow) => arrow.getAttribute("class"))
    expect(classes).toEqual([BOUND_ON_MARK, BOUND_MARK, BOUND_ON_MARK])
    const fills = arrows(container).map((a) => a.getAttribute("fill"))
    expect(fills).toEqual([BOUND_CUT_FILL, BOUND_FILL, BOUND_CUT_FILL])
  })
})

describe("a lower bound on a stacked BarChart", () => {
  it("draws an arrow over a stack whose whole is one and over an incident bar, none where the whole is unknown", () => {
    const series = [
      { key: "completed", label: "Completed" },
      { key: "cancelled", label: "Cancelled" },
      { key: "incidents", label: "Open incidents", kind: "incident" as const },
    ]
    const points = [
      point(0, { completed: { atLeast: 60 }, cancelled: 50, incidents: { atLeast: 2 } }),
      point(1, { completed: { atLeast: 40 }, cancelled: null, incidents: 1 }),
      point(2, { completed: 30, cancelled: 20 }),
    ]
    const { container } = bars({ series, points, stack: { label: "Ended" } })
    const [whole, incident] = arrows(container).map(arrowOf)
    expect(arrows(container)).toHaveLength(2)
    const [first, second, beside] = marks(container).map(barOf)
    // Over the stack's top, its second part's, in the stack's middle.
    expect(whole?.foot).toBe(Math.floor(second?.top ?? 0) - 2)
    expect(whole?.x).toBe(Math.round(first?.x ?? 0))
    expect(incident?.foot).toBe(Math.floor(beside?.top ?? 0) - 2)
    expect(cells().slice(0, 4)).toEqual(["at least 60", "50", "at least 110", "at least 2"])
  })
})

describe("a lower bound on a LineChart", () => {
  const POINTS = [
    point(0, { started: 10, ended: { atLeast: 6 } }),
    point(1, { started: { atLeast: 12 }, ended: null }),
    point(2, { started: 8, ended: 4 }),
  ]
  const lines = (props: Partial<BarChartProps> = {}) =>
    render(
      <LineChart
        label={LABEL}
        categoryLabel="Day"
        series={SERIES.slice(0, 2)}
        points={POINTS}
        {...props}
      />,
    )

  it("draws an arrow up from each lower bound's point in its series, none at a gap", () => {
    const { container } = lines()
    const [started, ended] = marks(container)
    const point = (group: Element | undefined, i: number) => {
      const d = group?.querySelector("path")?.getAttribute("d") ?? null
      return { x: xsOf(d)[i] ?? 0, y: ysOf(d)[i] ?? 0 }
    }
    expect(arrows(container)).toHaveLength(2)
    // In the series' order: the first series' arrows, then the second's.
    const [onStarted, onEnded] = arrows(container).map(arrowOf)
    expect(onStarted).toMatchObject({
      x: Math.round(point(started, 1).x),
      foot: Math.floor(point(started, 1).y) - 2,
    })
    expect(onEnded).toMatchObject({
      x: Math.round(point(ended, 0).x),
      foot: Math.floor(point(ended, 0).y) - 2,
    })
  })

  it("draws the arrows over every series' line and the hovered dots over the arrows' feet", () => {
    // Drawn with its series, the first series' arrow lay under the second series' line.
    const { container } = lines()
    const plot = screen.getByRole("group", { name: LABEL })
    fireEvent.focus(plot)
    fireEvent.keyDown(plot, { key: "Home" })
    const svg = container.querySelector('[role="group"] svg')
    const order = [...(svg?.querySelectorAll("[data-slot]") ?? [])].map((n) =>
      n.getAttribute("data-slot"),
    )
    expect(order.filter((slot) => slot === "chart-mark")).toHaveLength(2)
    expect(order.lastIndexOf("chart-mark")).toBeLessThan(order.indexOf("chart-bounds"))
    expect(order.filter((slot) => slot === "chart-dot")).toHaveLength(2)
    expect(order.lastIndexOf("chart-bound")).toBeLessThan(order.indexOf("chart-dot"))
  })

  it("keeps a reference's words clear of an arrow where a place allows", () => {
    width = 720
    // Without the arrow among the marks the words start at the plot's left, across the arrow.
    const bound = [point(0, { started: { atLeast: 50 } })]
    const points = [...bound, ...[1, 2, 3, 4].map((i) => point(i, { started: 50 }))]
    const props = {
      points,
      series: SERIES.slice(0, 1),
      references: [{ value: 60, label: "Target" }],
    }
    expect(wordsMeetArrow(lines(props).container)).toBe(false)
    cleanup()
    const tens = [...bound, ...[1, 2, 3, 4].map((i) => point(i, { started: 10 }))]
    expect(wordsMeetArrow(bars({ ...props, points: tens }).container)).toBe(false)
  })
})

/** Whether a reference's words come into an arrow's box with its ground. */
function wordsMeetArrow(container: HTMLElement): boolean {
  const node = container.querySelector('[data-slot="chart-reference-label"]')
  const [x, baseline] = [Number(node?.getAttribute("x")), Number(node?.getAttribute("y"))]
  const w = textWidth(node?.textContent ?? "")
  const anchor = node?.getAttribute("text-anchor")
  const left = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x
  const words = { left, right: left + w, top: baseline - 10, bottom: baseline + 3 }
  const [arrow] = arrows(container).map(arrowOf)
  if (!arrow) throw new Error("no arrow")
  const tip = { left: arrow.x - 5, right: arrow.x + 5, top: arrow.tip - 1, bottom: arrow.foot + 1 }
  return overlap(words, tip)
}
