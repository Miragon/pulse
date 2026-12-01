import { describe, expect, it } from "vitest"
import type { ChartReference } from "../../format/chart-types.js"
import { textWidth } from "./chart-layout.js"
import { placeReferences, type Box } from "./reference-layout.js"
import {
  across,
  broken,
  chartOf,
  crossings,
  dashless,
  linesOf,
  named,
  place,
  plotOf,
  seeded,
} from "./reference-layout.test-support.js"

/**
 * The one rule of the lines a plot draws: no reference's words stand across any of them but their
 * own (another reference's dash, the zero line, whether a reference at zero names it, is left out
 * or is absent), no two words stand over each other, every line drawn has its words by it, and
 * every reference whose words are drawn shows two dashes of its line at least (but one at zero,
 * whose line is the zero line); the row of a reference left out frees the places its line would
 * bar. The rest of the layout: `reference-layout.test.ts`.
 */

/** The labels' size at a 16, a 20 and a 24 px root. */
const SIZES = [13, 16.25, 19.5]
/** Short labels, and labels as wide as a narrow plot at a larger font setting, or wider. */
const LABELS = [
  "Target",
  "Floor",
  "Service level target",
  "Plan",
  "Contractual limit",
  "Limit",
  "Contractual limit for the whole quarter",
  "Daily goal for the whole support team",
]
/**
 * The seeds of the fuzz and the charts each lays out, each in both orders: about 1.3 s a seed
 * with coverage on, so a slower runner keeps well inside the bound.
 */
const SEEDS = [768, 1, 2, 3]
const CHARTS_PER_SEED = 1000
const BOUND = { timeout: 30_000 }

/**
 * A chart the fuzz draws from `draw`: bars or a line of 4 to 30 values above zero, below it or
 * either side, one to six references, the first at zero in half of them, most of the others near
 * zero (within 55 of it, on an axis of about 1,000), at 360 to 1,240 px, 80 to 160 px high, at the
 * labels of a 16, a 20 or a 24 px root.
 */
function drawChart(draw: () => number, n: number) {
  const pick = <T>(of: readonly T[]): T => of[Math.floor(draw() * of.length)]
  const sign = pick([1, -1, 0])
  const value = (scale: number) => {
    const raw = sign === 0 ? draw() * 2 * scale - scale : sign * draw() * scale
    return Math.round(raw * 10) / 10 || sign || 1
  }
  const values = Array.from({ length: pick([4, 10, 30]) }, () => value(1000))
  const atZero = draw() < 0.5
  const references: ChartReference[] = Array.from({ length: 1 + Math.floor(draw() * 6) }, (_, k) =>
    k === 0 && atZero
      ? { value: 0, label: "Break-even" }
      : { value: value(draw() < 0.6 ? 55 : 1100), label: pick(LABELS) },
  )
  const size = { width: pick([360, 480, 720, 1240]), height: pick([80, 120, 160]) }
  return { kind: pick(["bar", "line"] as const), values, references, ...size, px: SIZES[n % 3] }
}

/** What the layout of a drawn chart breaks, in either order of its references, in words. */
function wrongIn(chart: ReturnType<typeof drawChart>): string[] {
  const plot = chartOf(chart.kind, chart.values, chart.references, chart)
  const lines = linesOf(chart.references, plot)
  const forth = placeReferences(lines, plot)
  const back = placeReferences([...lines].reverse(), plot).reverse()
  const picture = (placed: typeof forth) =>
    JSON.stringify(placed.flatMap(({ label }) => (label ? [JSON.stringify(label)] : [])).sort())
  return [
    ...crossings(forth, plot.zero),
    ...crossings(back, plot.zero).map((wrong) => `in reverse, ${wrong}`),
    ...broken(
      forth.filter(({ label }) => label),
      plot,
    ),
    ...dashless(forth, plot),
    ...dashless(back, plot).map((wrong) => `in reverse, ${wrong}`),
    ...(picture(forth) === picture(back) ? [] : ["a picture of its own in reverse"]),
  ]
}

describe("the lines a plot draws", () => {
  it.each(SEEDS)("keep clear of every reference's words but their own, seed %i", BOUND, (seed) => {
    const draw = seeded(seed)
    const problems: string[] = []
    for (let n = 0; n < CHARTS_PER_SEED; n += 1) {
      const chart = drawChart(draw, n)
      const wrong = wrongIn(chart)
      if (wrong.length > 0) problems.push(`${JSON.stringify(chart)}: ${wrong.join("; ")}`)
    }
    expect(problems).toEqual([])
  })

  it("free the row of a reference left out, so three lines 8 px apart keep two", () => {
    // 800, 900 and 1,000 on a plot 80 px high: no place by the target keeps clear of both other
    // lines, and with the target left out the limit's words fit on its line above the plot and
    // the warning's under its own.
    for (const width of [360, 720, 1240]) {
      for (const px of SIZES) {
        const plot = plotOf(width, 80, [820, 800, 900, 1000], { px })
        const placed = place(named([800, 900, 1000]), plot)
        const name = `${String(width)} px, ${String(px)} px labels`
        const texts = placed.map(({ label }) => label?.text ?? null)
        expect(texts, name).toEqual(["Warning: 800", null, "Limit: 1000"])
        expect(crossings(placed, plot.zero), name).toEqual([])
        expect(
          broken(
            [placed[0], placed[2]].flatMap((at) => (at ? [at] : [])),
            plot,
          ),
        ).toEqual([])
      }
    }
  })

  it("are held by checks that name each way a layout breaks its promises", () => {
    // The fuzz passes only where its checks can fail: each names the layout that breaks one.
    const plot = plotOf(720, 160, [0, 1000])
    const box = { left: plot.left, right: plot.left + textWidth("Plan: 5"), top: 40, bottom: 58 }
    const at = (y: number, moved: Partial<Box> = {}) => ({
      y,
      dash: true,
      label: {
        text: "Plan: 5",
        x: box.left,
        anchor: "start" as const,
        baseline: 54,
        box: { ...box, ...moved },
      },
    })
    expect(broken([at(62)], plot)).toEqual([])
    expect(broken([{ y: 62, dash: true, label: null }], plot)).toEqual(["reference 0 has no words"])
    expect(broken([at(62, { left: plot.left - 1 })], plot)).toEqual([
      "Plan: 5 leaves the plot's sides",
    ])
    expect(broken([at(62, { top: 0, bottom: 4 })], plot)).toEqual([
      "Plan: 5 leaves the plot's height",
    ])
    expect(broken([at(62, { right: box.left + 1 })], plot)).toEqual([
      "Plan: 5 is wider than its box",
    ])
    expect(broken([at(58)], plot)).toEqual(["Plan: 5 leaves its line"])
    expect(broken([at(62), at(62)], plot)).toEqual(["Plan: 5 overlaps", "Plan: 5 overlaps"])
    // Beside its line 3 px off, or on it: by its line. Across another's dash or the zero line,
    // over other words, 4 px off its line: each named.
    expect(crossings([at(61)], 170.5)).toEqual([])
    expect(crossings([at(50)], 170.5)).toEqual([])
    const above = { left: box.left + 200, right: box.right + 200, top: 29, bottom: 47 }
    expect(crossings([at(61), at(50, above)], 170.5)).toEqual(['"Plan: 5" across the line at 50'])
    expect(crossings([at(61)], 50.5)).toEqual(['"Plan: 5" across the zero line'])
    // A reference left out draws no line, so no words run across it.
    expect(crossings([at(61), { ...at(50), label: null }], 170.5)).toEqual([])
    expect(crossings([at(61), at(61)], 170.5)).toEqual(['"Plan: 5" over "Plan: 5"'])
    expect(crossings([at(62)], 170.5)).toEqual(['"Plan: 5" away from its line'])
    expect(across([at(61), at(50, above)], 170.5)).toEqual([[50], []])
    // Words on their line as wide as the plot leave it no dash, or a stub: each named. Beside
    // it, or on it with two dashes beside them, the line shows; one at zero draws none.
    const wide = { left: plot.left, right: plot.right, top: 53, bottom: 71 }
    expect(dashless([at(62, wide)], plot)).toEqual(['"Plan: 5" draws its line empty'])
    expect(dashless([at(62, { ...wide, right: plot.right - 12 })], plot)).toEqual([
      '"Plan: 5" shows no two dashes of its line',
    ])
    expect(dashless([at(62, { ...wide, right: plot.right - 16 }), at(80, wide)], plot)).toEqual([])
    expect(dashless([{ ...at(62, wide), dash: false }], plot)).toEqual([])
  })
})
