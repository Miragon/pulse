import { describe, expect, it } from "vitest"
import {
  barFromZero,
  barPath,
  barSlot,
  crisp,
  crosshairPath,
  gutterWidth,
  linePath,
  placeLabels,
  scaleY,
  slots,
  textWidth,
  zeroGap,
} from "./chart-layout.js"

/** The widths the acceptance names: a phone, a tablet column, a wide page. */
const WIDTHS = [360, 720, 1240]

/** Dates as a dashboard writes them, the widest the formatters give (German, English). */
const DAY_LABELS = (n: number) =>
  Array.from({ length: n }, (_, i) => `${String((i % 28) + 1)}.${String((i % 12) + 1)}.2026`)

function boxes(labels: string[], width: number) {
  const left = gutterWidth(["10,000"])
  const s = slots(labels.length, left, width)
  return placeLabels(labels, s.center, s.step, 0, width).map((label) => {
    const w = textWidth(labels[label.index] ?? "")
    const start =
      label.anchor === "start" ? label.x : label.anchor === "end" ? label.x - w : label.x - w / 2
    return { index: label.index, start, end: start + w }
  })
}

describe("the point axis keeps the labels that fit", () => {
  it.each(WIDTHS.flatMap((width) => [7, 14, 30, 90].map((n) => [width, n] as const)))(
    "at %i px with %i points: no label touches its neighbour or leaves the chart",
    (width, n) => {
      const kept = boxes(DAY_LABELS(n), width)
      expect(kept.length).toBeGreaterThan(0)
      for (const box of kept) {
        expect(box.start).toBeGreaterThanOrEqual(0)
        expect(box.end).toBeLessThanOrEqual(width)
      }
      for (let i = 1; i < kept.length; i++) {
        expect(
          kept[i].start - kept[i - 1].end,
          `${String(width)}px, ${String(n)}`,
        ).toBeGreaterThanOrEqual(12)
      }
    },
  )

  it("always names the latest point and keeps every label where there is room", () => {
    const labels = DAY_LABELS(7)
    expect(boxes(labels, 1240).map((b) => b.index)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(boxes(DAY_LABELS(30), 360).at(-1)?.index).toBe(29)
  })

  it("keeps the end labels inside the chart by their own end", () => {
    const s = slots(3, 40, 200)
    const placed = placeLabels(["Monday 23", "Tue", "Wednesday 25"], s.center, s.step, 0, 200)
    expect(placed.at(-1)).toMatchObject({ index: 2, x: 200, anchor: "end" })
  })

  it("skips a point without a label", () => {
    const s = slots(3, 0, 600)
    expect(placeLabels(["a", "", "c"], s.center, s.step, 0, 600).map((l) => l.index)).toEqual([
      0, 2,
    ])
  })
})

describe("slots", () => {
  it("splits the plot evenly and finds the slot under a position, clamped", () => {
    const s = slots(4, 40, 440)
    expect(s.step).toBe(100)
    expect(s.center(0)).toBe(90)
    expect(s.indexAt(39)).toBe(0)
    expect(s.indexAt(141)).toBe(1)
    expect(s.indexAt(10_000)).toBe(3)
  })
})

describe("bars", () => {
  it("are at most 24 px wide with 2 px of the surface between them, centred in their slot", () => {
    const wide = barSlot(100, 2)
    expect(wide).toEqual({ width: 24, gap: 2, offset: 25 })
    const narrow = barSlot(20, 2)
    expect(narrow.width).toBe(7)
    expect(narrow.gap).toBe(2)
    expect(narrow.offset * 2 + narrow.width * 2 + narrow.gap).toBeCloseTo(20)
  })

  it("keep a pixel each and lose the gap when a slot is too narrow for it", () => {
    expect(barSlot(4, 2)).toMatchObject({ gap: 0 })
    expect(barSlot(1, 3).width).toBe(1)
    expect(barSlot(30, 1)).toMatchObject({ gap: 0, width: 24 })
  })

  it("round the data end by 4 px at most, square at the zero line", () => {
    expect(barPath(10, 20, 50, 150)).toBe(
      "M10 150 V54 A4 4 0 0 1 14 50 H26 A4 4 0 0 1 30 54 V150 Z",
    )
    // A thin or short bar rounds by what it has.
    expect(barPath(0, 4, 148, 150)).toContain("A2 2 0 0 1 2 148")
  })

  it("round the data end of a bar below zero too, its corners turned down", () => {
    expect(barPath(10, 20, 150, 50)).toBe(
      "M10 50 V146 A4 4 0 0 0 14 150 H26 A4 4 0 0 0 30 146 V50 Z",
    )
    expect(barPath(0, 4, 52, 50)).toContain("A2 2 0 0 0 2 52")
  })

  it("leave the zero line's pixel row to the line: up from its upper edge, down from its lower", () => {
    // A pixel per value with zero at 90.3: the zero line draws on the row from 90 to 91 (90.5).
    const y = (value: number) => 90.3 - value
    expect(crisp(y(0))).toBe(90.5)
    expect(barFromZero(0, 8, 50.3, y)).toMatch(/^M0 90 V44 .* V90 Z$/)
    expect(barFromZero(0, 8, -39.7, y)).toMatch(/^M0 91 V126 .* V91 Z$/)
  })

  it("reach a pixel past the zero line's row at least, either way, for a value near zero", () => {
    // The axis -50 to 100 over 160 px puts zero at 116.67, between two pixels (its row 117 to 118).
    const y = scaleY({ min: -50, max: 100 }, 170, 160)
    expect(barFromZero(0, 8, 1, y)).toBe(barPath(0, 8, y(1), 117))
    expect(barFromZero(0, 8, -1, y)).toBe(barPath(0, 8, 119, 118))
    expect(barFromZero(0, 8, 0.01, y)).toBe(barPath(0, 8, 116, 117))
    expect(barFromZero(0, 8, -0.01, y)).toBe(barPath(0, 8, 119, 118))
    // Its sign decides the way, never a scale that rounds it onto the zero line.
    const flat = () => 90.3
    expect(barFromZero(0, 8, 1e-300, flat)).toBe(barPath(0, 8, 89, 90))
    expect(barFromZero(0, 8, -1e-300, flat)).toBe(barPath(0, 8, 92, 91))
  })
})

describe("lines", () => {
  it("break where a point has no value", () => {
    expect(linePath([{ x: 0, y: 5 }, { x: 10, y: 6 }, null, { x: 30, y: 2 }])).toBe(
      "M0 5 L10 6 M30 2",
    )
  })

  it("scale from the lowest tick at the foot to the highest at the top, zero at the foot for counts", () => {
    const y = scaleY({ min: 0, max: 100 }, 170, 160)
    expect(y(0)).toBe(170)
    expect(y(100)).toBe(10)
    expect(scaleY({ min: 0, max: 0 }, 170, 160)(0)).toBe(170)
  })

  it("scale a value below zero under the zero line, never clamped to it", () => {
    const y = scaleY({ min: -50, max: 50 }, 170, 160)
    expect(y(0)).toBe(90)
    expect(y(-25)).toBe(130)
    expect(y(-50)).toBe(170)
    expect(y(50)).toBe(10)
  })
})

describe("the crosshair", () => {
  /** The plot's span: from its top grid line at 10 to its foot at 170. */
  const PLOT = { top: 10, bottom: 170 }

  it("runs from the top to the foot, broken around a zero line inside the plot by 2 px each side", () => {
    // The zero line on the row from 90 to 91.
    expect(crosshairPath(40.5, PLOT, [zeroGap(90)])).toBe("M40.5 10 V88 M40.5 93 V170")
  })

  it("stops 2 px short of a zero line at the foot or at the top", () => {
    expect(crosshairPath(40.5, PLOT, [zeroGap(170)])).toBe("M40.5 10 V168")
    expect(crosshairPath(40.5, PLOT, [zeroGap(10)])).toBe("M40.5 13 V170")
  })
})
