import { describe, expect, it } from "vitest"
import {
  arrowAbove,
  arrowBox,
  arrowPath,
  BOUND_GAP,
  type BoundArrow,
  cellArrow,
  isAtLeast,
  lineBounds,
  PLOT_ARROW,
  SMALL_ARROW,
  sparkArrow,
  sparkTop,
} from "./bound-marks.js"
import { scaleY } from "./chart-layout.js"
import type { SlottedSeries } from "./chart-series.js"
import type { Box } from "./reference-layout.js"
import type { ChartPoint } from "../../format/chart-types.js"
import type { Count } from "../../format/index.js"

/**
 * A lower bound's arrow: its outline and box, 2 px above a line's point, its stem on whole pixels,
 * in the middle of a heat cell that holds it, and the room a sparkline keeps for one only where its
 * arrow needs it; and where it lies on a filled mark, which forced colours cut it out of. A mark
 * holds an arrow where the arrow, its ground and a pixel of the mark on every side fit inside it,
 * wherever the arrow's pixels round to. A bar chart's arrows are `bound-bars.test.ts`'s.
 */

/** Whether `fill` holds `arrow`: its box with its ground, and a pixel of `fill` on every side. */
const holds = (fill: Box, arrow: BoundArrow) => {
  const box = arrowBox(arrow)
  return (
    box.left - 1 >= fill.left &&
    box.right + 1 <= fill.right &&
    box.top - 1 >= fill.top &&
    box.bottom + 1 <= fill.bottom
  )
}
/** Where a mark's left edge or top may lie past a whole pixel: every tenth of one. */
const TENTHS = Array.from({ length: 10 }, (_, i) => i / 10)

const TWO: SlottedSeries[] = [
  { key: "a", label: "A", slot: "first" },
  { key: "b", label: "B", slot: "second" },
]
const point = (i: number, values: Record<string, Count>): ChartPoint => ({
  key: `d${String(i)}`,
  label: `Nov ${String(20 + i)}`,
  values,
})

describe("isAtLeast", () => {
  it("is a lower bound of a finite number, nothing else", () => {
    expect([{ atLeast: 3 }, { atLeast: 0 }, { atLeast: -4 }].map(isAtLeast)).toEqual([
      true,
      true,
      true,
    ])
    const others = [3, 0, null, undefined, { atLeast: Number.NaN }]
    expect(others.map(isAtLeast)).toEqual([false, false, false, false, false])
    // A page without types can pass a lower bound of a text: it draws nothing, as unknown.
    expect(isAtLeast({ atLeast: "12" } as unknown as Count)).toBe(false)
  })
})

describe("an arrow", () => {
  it("is a stem 2 px wide under a head that points up, its tip its height above its foot", () => {
    expect(arrowPath({ x: 50, foot: 100, size: PLOT_ARROW })).toBe(
      "M49 100 V96 H46 L50 92 L54 96 H51 V100 Z",
    )
    expect(arrowPath({ x: 20, foot: 30, size: SMALL_ARROW })).toBe(
      "M19 30 V28 H17 L20 25 L23 28 H21 V30 Z",
    )
  })

  it("stands 2 px above the end it marks, its stem's middle on a whole pixel", () => {
    expect(arrowAbove(50.4, 100.7)).toEqual({ x: 50, foot: 100 - BOUND_GAP, size: PLOT_ARROW })
    expect(arrowAbove(50.6, 100, SMALL_ARROW)).toEqual({ x: 51, foot: 98, size: SMALL_ARROW })
  })

  it("lies in a box with its ground of 1 px", () => {
    expect(arrowBox({ x: 50, foot: 100, size: PLOT_ARROW })).toEqual({
      left: 45,
      right: 55,
      top: 91,
      bottom: 101,
    })
  })
})

describe("a line's arrows", () => {
  it("stand over each lower bound's point that the line draws", () => {
    const points = [
      point(0, { a: { atLeast: 10 } }),
      point(1, { a: 5 }),
      point(2, { a: { atLeast: 7 } }),
    ]
    const at = [{ x: 60.5, y: 80.25 }, { x: 160.5, y: 90 }, null]
    expect(lineBounds(TWO[0], points, at)).toEqual([arrowAbove(60.5, 80.25)])
  })
})

describe("a sparkline's room above its line", () => {
  const span = { min: 0, max: 30 }

  it("is a dot's without a lower bound, or with one low enough for its arrow", () => {
    expect(sparkTop([10, 20, 30], span, 19, 5)).toBe(5)
    expect(sparkTop([{ atLeast: 0 }, 20, 30], span, 19, 5)).toBe(5)
    expect(sparkTop([{ atLeast: 10 }, 20, 30], span, 19, 5)).toBe(5)
  })

  it("grows where the arrow over the highest bound would leave the box, so it ends inside", () => {
    // The arrow takes 2 px of gap, 5 px and 1 px of ground: the bound at the top sits 8 px down.
    expect(sparkTop([10, 20, { atLeast: 30 }], span, 19, 5)).toBe(8)
    const top = sparkTop([10, { atLeast: 27 }, 30], span, 19, 5)
    const at = scaleY(span, 19, 19 - top)(27)
    expect(at - 2 - SMALL_ARROW.height - 1).toBeCloseTo(0)
  })

  it("keeps a dot's on a line too short for an arrow above its foot", () => {
    expect(sparkTop([{ atLeast: 30 }], span, 8, 5)).toBe(5)
    expect(sparkTop([{ atLeast: 3 }], { min: 3, max: 3 }, 19, 5)).toBe(5)
  })

  it("holds the arrow's ground inside the box's top, over its point where it has no room above", () => {
    expect(sparkArrow(40.4, 8)).toEqual(arrowAbove(40.4, 8, SMALL_ARROW))
    expect(sparkArrow(40, 5)).toEqual({ x: 40, foot: SMALL_ARROW.height + 1, size: SMALL_ARROW })
  })
})

describe("a heat cell's arrow", () => {
  it("is the plot's in a roomy cell, the small one in a small cell, in its middle", () => {
    expect(cellArrow({ x: 10, y: 20, width: 30, height: 23 })).toEqual({
      x: 25,
      foot: 36,
      size: PLOT_ARROW,
    })
    expect(cellArrow({ x: 10.5, y: 20.5, width: 12, height: 21 })).toEqual({
      x: 17,
      foot: 34,
      size: SMALL_ARROW,
    })
    // The band inside the edge, a pixel narrower than the rect it is drawn on, takes the plot's
    // arrow at 13 px: 8 px, 1 px of ground and a pixel of the band either side, half a pixel more.
    expect(cellArrow({ x: 0, y: 0, width: 13.9, height: 21 })?.size).toBe(SMALL_ARROW)
    expect(cellArrow({ x: 0, y: 0, width: 14, height: 21 })?.size).toBe(PLOT_ARROW)
  })

  it("holds the arrow with its ground and a pixel of the band on every side, wherever it lies", () => {
    // The plot's arrow took a 12 px rect, its band 11 px: under a pixel beside its ground.
    for (const [width, size] of [
      [12, SMALL_ARROW],
      [14, PLOT_ARROW],
    ] as const) {
      for (const [x, top] of TENTHS.flatMap((t) => TENTHS.map((u) => [10 + t, 20 + u] as const))) {
        const inner = { x, y: top, width, height: 21 }
        const arrow = cellArrow(inner)
        const band = { left: x + 0.5, right: x + width - 0.5, top: top + 0.5, bottom: top + 20.5 }
        expect(arrow?.size).toBe(size)
        expect(arrow && holds(band, arrow), `${String(x)} ${String(top)}`).toBe(true)
      }
    }
  })

  it("lies on the band's mark where the mark covers the middle of its head", () => {
    // A 22 px cell's arrow: its tip at 27, its head's middle at 29, its foot at 35.
    const inner = { x: 10.5, y: 20.5, width: 30, height: 21 }
    const arrow = cellArrow(inner)
    expect(arrow).toEqual({ x: 26, foot: 35, size: PLOT_ARROW })
    // Bands 1 and 2 fill the cell from its foot to 20.5 and 25.75, band 3 to 31.
    expect(cellArrow(inner, 21)).toEqual({ ...arrow, onMark: true })
    expect(cellArrow(inner, 15.75)).toEqual({ ...arrow, onMark: true })
    expect(cellArrow(inner, 12.5)).toEqual({ ...arrow, onMark: true })
    expect(cellArrow(inner, 12.4)).toEqual(arrow)
    expect(cellArrow(inner, 10.5)).toEqual(arrow)
    expect(cellArrow(inner, 0)).toEqual(arrow)
  })

  it("is none in a cell too small for either, a year of days or of weeks on a phone", () => {
    expect(cellArrow({ x: 0, y: 0, width: 7, height: 23 })).toBeNull()
    expect(cellArrow({ x: 0, y: 0, width: 20, height: 10 })).toBeNull()
    expect(cellArrow({ x: 0, y: 0, width: 20, height: 11 })?.size).toBe(SMALL_ARROW)
    // A narrow year's 10 px cell: its head and ground would take its width, no band beside them,
    // and an 11 px cell's band, 9 px, holds the small arrow and its ground with half a pixel.
    expect(cellArrow({ x: 0.5, y: 0.5, width: 9, height: 21 })).toBeNull()
    expect(cellArrow({ x: 0.5, y: 0.5, width: 11.9, height: 21 })).toBeNull()
  })
})
