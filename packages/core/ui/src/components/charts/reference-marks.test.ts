import { describe, expect, it } from "vitest"
import { en } from "../../locale/messages-en.js"
import { crisp, crosshairPath, scaleY, slots, zeroGap } from "./chart-layout.js"
import type { SlottedSeries } from "./chart-series.js"
import {
  overlap,
  placeReferences,
  referenceLine,
  wordGaps,
  type Box,
  type PlotBox,
} from "./reference-layout.js"
import { barBoxes, barMarks, lineMarks } from "./reference-marks.js"

/**
 * Where a plot's marks lie for a reference's words to keep clear of (a bar chart's bars, a line
 * chart's lines and lone dots), the words placed clear of them where a place allows and over
 * them where none does, and the room the crosshair leaves the words.
 */

/** A plot of 160 px from its top at 10 to its foot at 170, its axis 0 to 1,000, 720 px wide. */
const y = scaleY({ min: 0, max: 1000 }, 170, 160)
const geometry = slots(7, 40, 720)
const ONE: SlottedSeries[] = [{ key: "v", label: "Orders", slot: "first" }]
const plotOf = (marks: (box: Box) => boolean): PlotBox => ({
  left: 44,
  right: 720,
  top: 10,
  roof: 0,
  foot: 170,
  grid: [0, 500, 1000].map((tick) => crisp(y(tick))),
  zero: crisp(y(0)),
  marks,
  px: 13,
})
const pointsOf = (values: readonly (number | null)[]) =>
  values.map((v, i) => ({ key: `d${String(i)}`, label: `Nov ${String(20 + i)}`, values: { v } }))
const target = (value: number) => [
  referenceLine(
    { label: "Target", value: String(value) },
    crisp(y(value)),
    plotOf(() => false),
    en.chart.reference,
  ),
]

describe("a bar chart's marks", () => {
  it("are its bars, each from the zero line to its value, none for a zero or no value", () => {
    const bars = barBoxes(pointsOf([600, 0, null, -200]), ONE, slots(4, 40, 440), y)
    expect(bars).toHaveLength(2)
    expect(bars[0]).toMatchObject({ top: y(600), bottom: y(0) })
    expect(bars[1]).toMatchObject({ top: y(0), bottom: y(-200) })
    expect((bars[0]?.right ?? 0) - (bars[0]?.left ?? 0)).toBe(24)
  })

  it("keep the words clear where a place allows: past bars over the target", () => {
    // The first two days rise past the target of 500; the words leave them to the third day.
    const bars = barBoxes(pointsOf([700, 650, 300, 280, 320, 290, 310]), ONE, geometry, y)
    const [placed] = placeReferences(target(500), plotOf(barMarks(bars)))
    const box = placed?.label?.box ?? { left: 0, right: 0, top: 0, bottom: 0 }
    expect(bars.filter((bar) => overlap(bar, box))).toEqual([])
    expect(box.left).toBeGreaterThan(bars[1]?.right ?? 0)
  })

  it("leave words above the zero line room over a bar below zero, which only meets the line", () => {
    const signed = scaleY({ min: -400, max: 400 }, 170, 160)
    const bars = barBoxes(pointsOf([-300, 200, 150, 300, 250, 350, 100]), ONE, geometry, signed)
    const zero = [{ y: crisp(signed(0)), dash: false, text: "Break-even: 0", onText: null }]
    const [placed] = placeReferences(zero, plotOf(barMarks(bars)))
    // Above the zero line at the plot's left, over the first day's bar below zero.
    expect(placed?.label?.box.left).toBe(44)
    expect(placed?.label?.box.bottom).toBeLessThan(placed?.y ?? 0)
  })

  it("take the words over a bar where every place has one: a ring keeps them legible", () => {
    const bars = barBoxes(
      pointsOf(Array.from({ length: 30 }, () => 800)),
      ONE,
      slots(30, 40, 720),
      y,
    )
    const [placed] = placeReferences(target(500), plotOf(barMarks(bars)))
    expect(placed?.label?.box.left).toBe(44)
    expect(placed?.label?.text).toBe("Target: 500")
  })
})

describe("a line chart's marks", () => {
  const at = (values: readonly (number | null)[]) =>
    values.map((v, i) => (v === null ? null : { x: geometry.center(i), y: y(v) }))

  it("are its lines between two values and the dot of a value alone, never a gap", () => {
    const marks = lineMarks([at([200, 800, null, 300, null])])
    const near = (x: number, value: number): Box => ({
      left: x - 1,
      right: x + 1,
      top: y(value) - 1,
      bottom: y(value) + 1,
    })
    // Halfway between the first two days, the line stands at 500.
    expect(marks(near((geometry.center(0) + geometry.center(1)) / 2, 500))).toBe(true)
    expect(marks(near((geometry.center(0) + geometry.center(1)) / 2, 900))).toBe(false)
    // The day alone between two gaps is a dot of 4 px; the gap draws nothing.
    expect(marks(near(geometry.center(3) + 3, 300))).toBe(true)
    expect(marks(near((geometry.center(1) + geometry.center(3)) / 2, 550))).toBe(false)
  })

  it("keep the words clear where a place allows: past a line that crosses the target", () => {
    // The first two days run at 600, where the words above the target would sit at the left.
    const lines = [at([600, 600, 300, 280, 320, 290, 310])]
    const [placed] = placeReferences(target(500), plotOf(lineMarks(lines)))
    const box = placed?.label?.box ?? { left: 0, right: 0, top: 0, bottom: 0 }
    expect(lineMarks(lines)(box)).toBe(false)
    expect(box.left).toBeGreaterThan(44)
  })
})

describe("a plot of a year's days", () => {
  // 365 days on 680 px, two lines and a gap of a week, and a bar per day: the marks a box asks
  // are those along it, and they answer as every mark asked one by one would.
  const year = slots(365, 40, 720)
  const value = (i: number) => 500 + Math.round(400 * Math.sin(i / 9))
  const lines = [0, 1].map((n) =>
    Array.from({ length: 365 }, (_, i) =>
      n === 1 && i > 100 && i < 108 && i !== 104
        ? null
        : { x: year.center(i), y: y(value(i) / (n + 1)) },
    ),
  )
  const days = pointsOf(Array.from({ length: 365 }, (_, i) => value(i)))
  const bars = barBoxes(days, ONE, year, y)
  const boxes = Array.from({ length: 400 }, (_, i) => {
    const left = 30 + ((i * 37) % 690)
    const top = 10 + ((i * 53) % 150)
    return { left, right: left + 40 + (i % 5) * 20, top, bottom: top + 18 }
  })

  it("asks a bar chart's bars along a box", () => {
    const marks = boxes.map(barMarks(bars))
    expect(marks).toEqual(boxes.map((box) => bars.some((bar) => overlap(bar, box))))
    expect(new Set(marks)).toEqual(new Set([true, false]))
  })

  it("asks a line chart's stretches and dots along a box", () => {
    // One by one: each day with the days beside it, whose marks are a stretch or a dot or none.
    const oneByOne = (box: Box) =>
      lines.some((at) =>
        at.some((p, i) => p && lineMarks([[at[i - 1] ?? null, p, at[i + 1] ?? null]])(box)),
      )
    const marks = boxes.map(lineMarks(lines))
    expect(marks).toEqual(boxes.map(oneByOne))
    expect(new Set(marks)).toEqual(new Set([true, false]))
    // The dot of the day alone in the gap, which no stretch reaches.
    const dot = lines[1]?.[104] ?? { x: 0, y: 0 }
    const near = { left: dot.x - 1, right: dot.x + 1, top: dot.y + 2, bottom: dot.y + 3 }
    expect(lineMarks(lines)(near)).toBe(true)
  })
})

describe("the crosshair beside a reference's words", () => {
  const placed = placeReferences(
    target(250),
    plotOf(() => false),
  )
  const box = placed[0]?.label?.box ?? { left: 0, right: 0, top: 0, bottom: 0 }

  it("leaves their box and 2 px either side where it runs through them", () => {
    const x = Math.round(box.left + 10) + 0.5
    expect(wordGaps(placed, x)).toEqual([{ top: box.top - 2, bottom: box.bottom + 2 }])
    const path = crosshairPath(x, { top: 10, bottom: 170 }, [zeroGap(170), ...wordGaps(placed, x)])
    expect(path).toBe(
      `M${String(x)} 10 V${String(box.top - 2)} M${String(x)} ${String(box.bottom + 2)} V168`,
    )
  })

  it("runs whole where it passes beside them, or where no reference has words", () => {
    expect(wordGaps(placed, box.right + 2.5)).toEqual([])
    expect(wordGaps(placed, box.left - 2.5)).toEqual([])
    expect(wordGaps([{ y: 90.5, dash: true, label: null }], 100.5)).toEqual([])
  })
})
