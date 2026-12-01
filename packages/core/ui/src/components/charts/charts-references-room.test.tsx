// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { setFormatLocale } from "../../format/index.js"
import type { ChartPoint, ChartReference } from "../../format/chart-types.js"
import { BarChart } from "./BarChart.js"
import { textWidth } from "./chart-layout.js"
import { PLOT } from "./chart-series.js"
import { LineChart } from "./LineChart.js"

/**
 * Where a chart puts a reference's words when room is short, at a measured width: every line it
 * draws has its words on the plot, beside it or on it (the dash broken under them, two dashes of
 * it still showing beside them, so no words stand without their line), never across
 * another reference's line or the zero line, whether a reference at zero names it or not, wherever
 * a place holds them all, whatever order the page lists them in, at a reader's larger font size
 * too, and a line whose words find no place it leaves out whole, its row of the table still naming
 * it, the others free to take the places its line would bar; words clear of the bars where a
 * place allows; the zero line kept solid under a reference at zero; and words measured at the size
 * a reader's font setting gives them.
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
  document.documentElement.style.fontSize = ""
  width = 720
})

const pointsOf = (values: readonly number[]): ChartPoint[] =>
  values.map((v, i) => ({ key: `d${String(i)}`, label: `Nov ${String(20 + i)}`, values: { v } }))
const ONE = [{ key: "v", label: "Orders" }]
const CHARTS = [
  ["BarChart", BarChart],
  ["LineChart", LineChart],
] as const

const texts = (container: ParentNode, selector: string) =>
  [...container.querySelectorAll(selector)].map((node) => node.textContent)
const boxOf = (node: Element, px = 13) => {
  const x = Number(node.getAttribute("x"))
  const width = textWidth(node.textContent ?? "", px)
  return node.getAttribute("text-anchor") === "end" ? [x - width, x] : [x, x + width]
}

/**
 * For each of a chart's words, the rows of the lines it draws that their box runs across: every
 * reference's dash that runs on under them (a dash breaks only under its own words on it) and the
 * zero line, whether a reference at zero names it, is left out or is absent. The box is the
 * layout's: the labels' ascent and descent at `px` from the baseline, their width at `px`.
 */
function across(container: ParentNode, px: number): number[][] {
  const dashes = [...container.querySelectorAll('[data-slot="chart-reference"]')].map((path) => {
    const d = path.getAttribute("d") ?? ""
    const stretches = [...d.matchAll(/M([\d.]+) ([\d.]+) H([\d.]+)/g)]
    return {
      y: Number(stretches[0]?.[2]),
      runs: stretches.map(([, from, , to]) => [Number(from), Number(to)]),
    }
  })
  const axis = container.querySelector(`[data-slot="chart-value-axis"] line[class="${PLOT.zero}"]`)
  const zero = { y: Number(axis?.getAttribute("y1")), runs: [[-Infinity, Infinity]] }
  const words = [...container.querySelectorAll('[data-slot="chart-reference-label"]')]
  return words.map((word) => {
    const baseline = Number(word.getAttribute("y"))
    const [top, bottom] = [baseline - (14 * px) / 13, baseline + (4 * px) / 13]
    const [left = 0, right = 0] = boxOf(word, px)
    return [zero, ...dashes]
      .filter(
        ({ y, runs }) =>
          top < y && y < bottom && runs.some(([a = 0, b = 0]) => a < right && left < b),
      )
      .map(({ y }) => y)
  })
}

/**
 * The longest stretch each drawn reference line paints (a dash breaks only under its own words on
 * it), in px; 0 for a path drawn empty.
 */
const longest = (container: ParentNode) =>
  [...container.querySelectorAll('[data-slot="chart-reference"]')].map((path) =>
    Math.max(
      0,
      ...[...(path.getAttribute("d") ?? "").matchAll(/M([\d.]+) [\d.]+ H([\d.]+)/g)].map(
        ([, from = "0", to = "0"]) => Number(to) - Number(from),
      ),
    ),
  )

function draw(
  Chart: (typeof CHARTS)[number][1],
  values: number[],
  references: ChartReference[],
  height?: number,
) {
  return render(
    <Chart
      label="Orders"
      categoryLabel="Day"
      series={ONE}
      points={pointsOf(values)}
      references={references}
      height={height}
    />,
  )
}

describe("a reference's words when room is short", () => {
  it.each(CHARTS)("%s names a limit at the axis' top with a target 16 px below it", (_, Chart) => {
    // The orders reach 820; the axis ends at the limit of 1,000, the target 16 px under it.
    const { container } = draw(
      Chart,
      [600, 700, 820, 750],
      [
        { value: 900, label: "Target" },
        { value: 1000, label: "Limit" },
      ],
    )
    expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual([
      "Target: 900",
      "Limit: 1,000",
    ])
    // The limit's words on its line at the plot's top, the dash broken under them.
    const limit = container.querySelectorAll('[data-slot="chart-reference"]')[1]
    expect(limit?.getAttribute("d")).toMatch(/^M[\d.]+ 10\.5 H720$/)
    expect(texts(container, "tfoot th")).toEqual(["Target: 900", "Limit: 1,000"])
  })

  it.each(CHARTS)("%s names three thresholds 16 px apart", (_, Chart) => {
    for (width of [360, 720, 1240]) {
      const { container, unmount } = draw(
        Chart,
        [600, 700, 820, 750],
        [
          { value: 800, label: "Warning" },
          { value: 900, label: "Target" },
          { value: 1000, label: "Limit" },
        ],
      )
      expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual([
        "Warning: 800",
        "Target: 900",
        "Limit: 1,000",
      ])
      unmount()
    }
  })

  it.each(CHARTS)("%s names two long labels at a phone's width in either order", (_, Chart) => {
    // The orders reach 820. Below its line the target's words would stand over the bars, on it
    // they would leave the limit on the axis' top no place: the limit was dropped listed second.
    width = 360
    const pair = [
      { value: 900, label: "Service level target" },
      { value: 1000, label: "Contractual limit" },
    ]
    const drawn = (references: ChartReference[]) => {
      const { container, unmount } = draw(Chart, [600, 700, 820, 750], references)
      const words = texts(container, '[data-slot="chart-reference-label"]')
      const paths = container.querySelectorAll('[data-slot="chart-reference"]')
      const result = { words, paths: paths.length, across: across(container, 13).flat() }
      unmount()
      return result
    }
    const forth = drawn(pair)
    expect(forth).toEqual({
      words: ["Service level target: 900", "Contractual limit: 1,000"],
      paths: 2,
      across: [],
    })
    const back = drawn([...pair].reverse())
    expect({ ...back, words: [...back.words].reverse() }).toEqual(forth)
  })

  it.each(CHARTS)("%s at a 20 px root names each line by its own words only", (_, Chart) => {
    // The labels at 16.25 px: the room above the plot grows with them, so the limit's words on
    // its line at the axis' top fit there, never across the target's line under it.
    document.documentElement.style.fontSize = "20px"
    for (width of [360, 720]) {
      for (const pair of [
        [
          { value: 900, label: "Target" },
          { value: 1000, label: "Limit" },
        ],
        [
          { value: 900, label: "Service level target" },
          { value: 1000, label: "Contractual limit" },
        ],
      ]) {
        const { container, unmount } = draw(Chart, [600, 700, 820, 750], pair)
        const name = `${String(width)} px, ${pair[0]?.label ?? ""}`
        expect(texts(container, '[data-slot="chart-reference-label"]'), name).toHaveLength(2)
        expect(across(container, 16.25), name).toEqual([[], []])
        unmount()
      }
    }
  })

  it.each(CHARTS)("%s shows a long limit's line at the axis' top beside its words", (_, Chart) => {
    // The limit's words on its line would take the whole plot at a phone's width, at a 20 or a
    // 24 px root: cut to what leaves two dashes of the line showing, so the words never stand
    // alone, and the target 16 px under them keeps its line and words.
    const pair = [
      { value: 900, label: "Target" },
      { value: 1000, label: "Contractual limit for the whole quarter" },
    ]
    for (const root of [16, 20, 24]) {
      document.documentElement.style.fontSize = `${String(root)}px`
      for (width of [360, 480]) {
        const { container, unmount } = draw(Chart, [600, 700, 820, 750, 640], pair)
        const name = `${String(width)} px at a ${String(root)} px root`
        const words = texts(container, '[data-slot="chart-reference-label"]')
        expect(words, name).toEqual([
          "Target: 900",
          expect.stringMatching(/^Contractual .+: 1,000$/),
        ])
        expect(longest(container), name).toEqual([expect.any(Number), expect.any(Number)])
        expect(Math.min(...longest(container)), name).toBeGreaterThanOrEqual(14)
        expect(across(container, (13 * root) / 16), name).toEqual([[], []])
        unmount()
      }
    }
  })

  it.each(CHARTS)(
    "%s names two of three thresholds 8 px apart, the target left out",
    (_, Chart) => {
      // A plot 80 px high: no place by the target's line keeps clear of both others. Left out, it
      // bars no place of theirs, so the limit's words stand on its line above the plot and the
      // warning's under its own.
      width = 360
      const thresholds = [
        { value: 800, label: "Warning" },
        { value: 900, label: "Target" },
        { value: 1000, label: "Limit" },
      ]
      const { container } = draw(Chart, [600, 700, 820, 750], thresholds, 80)
      expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual([
        "Warning: 800",
        "Limit: 1,000",
      ])
      expect(container.querySelectorAll('[data-slot="chart-reference"]')).toHaveLength(2)
      expect(across(container, 13)).toEqual([[], []])
      expect(texts(container, "tfoot th")).toEqual(["Warning: 800", "Target: 900", "Limit: 1,000"])
    },
  )

  it("keeps a floor's words off the zero line that a reference at zero names", () => {
    // The bars stand below zero, the floor 15 under it: its words above its line would stand
    // across the zero line, where they would read as the break-even's words.
    const profits = [80, -60, -90, 40, -70, -100, -85, -95, -75, -65]
    const references = [
      { value: 0, label: "Break-even" },
      { value: -15, label: "Floor" },
    ]
    for (width of [360, 480]) {
      const { container, unmount } = draw(BarChart, profits, references)
      const name = `${String(width)} px`
      expect(texts(container, '[data-slot="chart-reference-label"]'), name).toHaveLength(2)
      expect(across(container, 13), name).toEqual([[], []])
      unmount()
    }
  })

  it("keeps a target's words off the zero line at a 20 px root", () => {
    // The target 10 over the zero line that the break-even names, the labels at 16.25 px.
    document.documentElement.style.fontSize = "20px"
    width = 360
    const references = [
      { value: 0, label: "Break-even" },
      { value: 10, label: "Target" },
    ]
    const { container } = draw(LineChart, [-100, 80, 100, -60, 90, 70], references)
    expect(texts(container, '[data-slot="chart-reference-label"]')).toHaveLength(2)
    expect(across(container, 16.25)).toEqual([[], []])
  })

  it("keeps a floor's words off the zero line with no reference at zero", () => {
    // The floor alone, 15 under the zero line the bars hang from: its words above its line would
    // stand across the zero line, which no reference names, and read as struck through.
    const profits = [80, -60, -90, 40, -70, -100, -85, -95, -75, -65]
    for (width of [360, 480]) {
      const { container, unmount } = draw(BarChart, profits, [{ value: -15, label: "Floor" }])
      const name = `${String(width)} px`
      expect(texts(container, '[data-slot="chart-reference-label"]'), name).toEqual(["Floor: -15"])
      expect(across(container, 13), name).toEqual([[]])
      unmount()
    }
  })

  it("keeps a target's words off the zero line at a 20 px root with no reference at zero", () => {
    document.documentElement.style.fontSize = "20px"
    width = 360
    const { container } = draw(
      LineChart,
      [-100, 80, 100, -60, 90, 70],
      [{ value: 10, label: "Target" }],
    )
    expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual(["Target: 10"])
    expect(across(container, 16.25)).toEqual([[]])
  })

  it("keeps a reference at zero and leaves out a line whose words find no place by it", () => {
    // At a 24 px root a limit of 37.8 lies 3 px over the zero line: no place by its line keeps
    // off the zero line, which stays drawn whichever reference is left out, so the contractual
    // limit is left out, never the limit at zero whose words fit above the zero line.
    document.documentElement.style.fontSize = "24px"
    const references = [
      { value: 0, label: "Limit" },
      { value: 37.8, label: "Contractual limit" },
    ]
    const { container } = draw(BarChart, [-8, -460, 46, -270], references, 120)
    expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual(["Limit: 0"])
    expect(container.querySelector('[data-slot="chart-reference"]')).toBeNull()
    expect(across(container, 19.5)).toEqual([[]])
    expect(texts(container, "tfoot th")).toEqual(["Limit: 0", "Contractual limit: 37.8"])
  })

  it("leaves a reference out whole where its words find no place, its row still naming it", () => {
    width = 140
    const plans = [1, 2, 3].map((n) => ({ value: 250, label: `Plan ${String(n)}` }))
    const { container } = draw(LineChart, [100, 300], plans)
    expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual([
      "Plan 1: 250",
      "Plan 2: 250",
    ])
    expect(container.querySelectorAll('[data-slot="chart-reference"]')).toHaveLength(2)
    expect(texts(container, "tfoot th")).toEqual(["Plan 1: 250", "Plan 2: 250", "Plan 3: 250"])
  })

  it("keeps the words clear of the bars where a place allows", () => {
    // The first two days rise past the target of 500, the rest stay under it: the words leave
    // the first two to stand above the line over the days below it.
    const { container } = draw(
      BarChart,
      [700, 650, 300, 280, 320, 290, 310],
      [{ value: 500, label: "Target" }],
    )
    const words = container.querySelector('[data-slot="chart-reference-label"]')
    const row = Number(
      / ([\d.]+) H/.exec(
        container.querySelector('[data-slot="chart-reference"]')?.getAttribute("d") ?? "",
      )?.[1],
    )
    const [left = 0] = words ? boxOf(words) : []
    const second = container.querySelectorAll('[data-slot="chart-mark"]')[1]
    const [, x = "0"] = /^M([\d.]+) /.exec(second?.getAttribute("d") ?? "") ?? []
    expect(left).toBeGreaterThan(Number(x) + 24)
    expect(Number(words?.getAttribute("y"))).toBeLessThan(row)
  })

  it.each(CHARTS)("%s keeps the zero line solid under a reference at zero", (_, Chart) => {
    const { container } = draw(Chart, [-200, 300, 150], [{ value: 0, label: "Break-even" }])
    const zero = container.querySelector(
      `[data-slot="chart-value-axis"] line[class="${PLOT.zero}"]`,
    )
    expect(zero).not.toBeNull()
    expect(container.querySelector('[data-slot="chart-reference"]')).toBeNull()
    expect(container.querySelector('[data-slot="chart-reference-ground"]')).toBeNull()
    expect(texts(container, '[data-slot="chart-reference-label"]')).toEqual(["Break-even: 0"])
    expect(texts(container, "tfoot th")).toEqual(["Break-even: 0"])
  })

  it("measures the words at the size a reader's font setting gives them", () => {
    const label = "Agreed time to the first answer under our service level"
    const words = () => {
      const { container, unmount } = draw(BarChart, [5400000, 2700000], [{ value: 3600000, label }])
      const text = container.querySelector('[data-slot="chart-reference-label"]')?.textContent ?? ""
      const left = Number(
        container.querySelector('[data-slot="chart-value-axis"] line')?.getAttribute("x1"),
      )
      unmount()
      return { text, room: width - left - 4 }
    }
    width = 360
    const usual = words()
    document.documentElement.style.fontSize = "20px"
    const large = words()
    // At 16.25 px fewer letters fit, and the words still end inside the plot.
    expect(large.text.length).toBeLessThan(usual.text.length)
    expect(textWidth(large.text, 16.25)).toBeLessThanOrEqual(large.room)
    expect(textWidth(usual.text, 16.25)).toBeGreaterThan(usual.room)
  })

  it("refuses references that are not a list, naming what it got", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const one = { value: 500, label: "Target" } as unknown as ChartReference[]
    expect(() => draw(BarChart, [100], one)).toThrow(
      'BarChart takes its references as a list, [{ value, label }, …], never {"value":500,"label":"Target"}.',
    )
  })
})
