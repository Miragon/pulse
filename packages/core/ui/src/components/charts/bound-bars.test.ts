import { describe, expect, it } from "vitest"
import {
  arrowAbove,
  arrowBox,
  arrowRoom,
  BAR_ARROW_WIDTH,
  barArrow,
  barBounds,
  type BarSpan,
  BOUND_GAP,
  type BoundArrow,
  footRoom,
  PLOT_ARROW,
} from "./bound-marks.js"
import { barEnd, barSlot, scaleY, slots } from "./chart-layout.js"
import type { SeriesSlot, SlottedSeries } from "./chart-series.js"
import type { Box } from "./reference-layout.js"
import { stackGroups, stackOf, type Stack } from "./chart-stack.js"
import type { ChartPoint } from "../../format/chart-types.js"
import type { Count } from "../../format/index.js"

/**
 * Where a lower bound's arrow stands on a bar chart: 2 px above a bar's end, its stem on whole
 * pixels, over a stack's whole and an incident bar beside it; below zero inside a bar that holds
 * it, else under its end, and the room a bar chart keeps under its plot for that. A bar narrower
 * than the arrow with its ground, 11 px wherever the stem's middle rounds to, takes none, so no
 * arrow overhangs its bar into a neighbour, above zero or below, in any slot, on a stack and in
 * grouped bars of two series.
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
/** Whether `arrow` with its ground lies across `bar` alone: inside its left and right edge. */
const across = (bar: BarSpan, arrow: BoundArrow | null | undefined) => {
  const box = arrow ? arrowBox(arrow) : null
  return box !== null && box.left >= bar.x && box.right <= bar.x + bar.width
}
/** A bar `width` px wide whose middle is at `middle`. */
const span = (middle: number, width: number) => ({ x: middle - width / 2, width })
/** Where a mark's left edge may lie past a whole pixel: every tenth of one. */
const TENTHS = Array.from({ length: 10 }, (_, i) => i / 10)
const SLOTS: readonly SeriesSlot[] = ["first", "second", "incident"]

/** A plot of 160 px from its top at 10 to its foot at 170, its axis -100 to 300. */
const y = scaleY({ min: -100, max: 300 }, 170, 160)
const geometry = slots(4, 40, 440)
const TWO: SlottedSeries[] = [
  { key: "a", label: "A", slot: "first" },
  { key: "b", label: "B", slot: "second" },
]
const point = (i: number, values: Record<string, Count>): ChartPoint => ({
  key: `d${String(i)}`,
  label: `Nov ${String(20 + i)}`,
  values,
})

describe("a bar chart's arrows", () => {
  const bar = barSlot(geometry.step, 2)
  const middle = (index: number, j: number) =>
    Math.round(
      geometry.left +
        index * geometry.step +
        bar.offset +
        j * (bar.width + bar.gap) +
        bar.width / 2,
    )

  it("stand over each lower bound's bar in its place in the group, none over an exact or unknown one", () => {
    const points = [
      point(0, { a: 120, b: { atLeast: 200 } }),
      point(1, { a: null, b: 80 }),
      point(2, { a: { atLeast: 0 }, b: { atLeast: -50 } }),
    ]
    expect(barBounds(points, TWO, geometry, y)).toEqual([
      arrowAbove(middle(0, 1), y(200)),
      // A lower bound of 0 draws no bar: its arrow stands on the zero line's row.
      arrowAbove(middle(2, 0), Math.round(y(0))),
      // Below zero the arrow stands inside the bar, over its end: the value may lie nearer zero.
      arrowAbove(middle(2, 1), y(-50)),
    ])
    expect(barEnd(-50, y)).toBe(y(-50))
  })

  it("stand over a bar a pixel past the zero line, the least a bar reaches", () => {
    const [arrow] = barBounds([point(0, { a: { atLeast: 0.01 } })], TWO.slice(0, 1), geometry, y)
    expect(arrow?.foot).toBe(Math.round(y(0)) - 1 - BOUND_GAP)
  })

  it("lie on a filled bar below zero, the first series' or the incidents', not the second's", () => {
    // y(0) is 130, y(-50) 150: a bar of 19 px holds the arrow and its ground under the zero line.
    expect(barArrow(span(60, 24), -50, y, "first")).toEqual({
      ...arrowAbove(60, 150),
      onMark: true,
    })
    expect(barArrow(span(60, 24), -50, y, "incident")).toEqual({
      ...arrowAbove(60, 150),
      onMark: true,
    })
    expect(barArrow(span(60, 24), -50, y, "second")).toEqual(arrowAbove(60, 150))
    expect(barArrow(span(60, 24), 50, y, "first")).toEqual(arrowAbove(60, y(50)))
  })

  /** The arrow under the end `end` of a bar below zero, its stem at `x`, pointing up at it. */
  const under = (x: number, end: number) => ({
    x,
    foot: Math.ceil(end) + BOUND_GAP + PLOT_ARROW.height,
    size: PLOT_ARROW,
  })

  it("stand under a bar below zero too short to hold one, pointing up at its end", () => {
    // -5 ends at 132, a pixel past the least: the arrow's tip 2 px under it, its ground clear.
    const end = barEnd(-5, y)
    expect(end).toBe(132)
    expect(barArrow(span(60.4, 24), -5, y, "first")).toEqual(under(60, 132))
    // -27.5 ends at 141: its box's top, 130, would lie on the zero line's row, 130.
    expect(barArrow(span(60, 24), -27.5, y, "first")).toEqual(under(60, 141))
    // -30 ends at 142: its box's top, 131, lies under the row.
    expect(barArrow(span(60, 24), -30, y, "first")).toEqual({
      ...arrowAbove(60, 142),
      onMark: true,
    })
  })

  it("stand under a bar below zero 11 or 12 px wide, too narrow to hold one, never cut out of it", () => {
    // Cut out of a bar under 13 px, the head ran past the bar onto the card.
    expect(arrowRoom(PLOT_ARROW)).toEqual({ width: 13, height: 13 })
    for (const slot of SLOTS) {
      expect(barArrow(span(60, 11), -50, y, slot)).toEqual(under(60, 150))
      expect(barArrow(span(60, 12.9), -50, y, slot)).toEqual(under(60, 150))
    }
    expect(barArrow(span(60, 13), -50, y, "first")).toEqual({
      ...arrowAbove(60, 150),
      onMark: true,
    })
  })

  it("hold an arrow inside a bar 13 px wide with a pixel of it on either side, wherever it lies", () => {
    for (const left of TENTHS.map((t) => 50 + t)) {
      const arrow = barArrow({ x: left, width: 13 }, -50, y, "first")
      const bar = { left, right: left + 13, top: Math.round(y(0)), bottom: barEnd(-50, y) }
      expect(arrow?.onMark === true && holds(bar, arrow), String(left)).toBe(true)
    }
  })
})

describe("a bar narrower than the arrow with its ground", () => {
  it("takes none: the arrow and its ground are 10 px, its stem's middle half a pixel either way", () => {
    expect(BAR_ARROW_WIDTH).toBe(11)
    const box = arrowBox(arrowAbove(60, 100))
    expect(box.right - box.left).toBe(10)
    for (const slot of SLOTS) {
      for (const n of [50, 0, -5, -50]) {
        // One pixel under the width and a tenth of one: none, above zero, on it and below.
        expect(barArrow(span(60, 10), n, y, slot), `${slot} ${String(n)}`).toBeNull()
        expect(barArrow(span(60.5, 10.9), n, y, slot), `${slot} ${String(n)}`).toBeNull()
        expect(barArrow(span(60.5, 11), n, y, slot), `${slot} ${String(n)}`).not.toBeNull()
      }
    }
  })

  it("never draws its arrow past a bar it takes one on, above zero or below, wherever the bar lies", () => {
    // 10 px laid on a half pixel: the stem rounds up, its ground half a pixel past the right edge.
    expect(across({ x: 50.5, width: 10 }, arrowAbove(55.5, 100))).toBe(false)
    for (const width of [11, 12, 12.9]) {
      for (const left of TENTHS.map((t) => 50 + t)) {
        const bar = { x: left, width }
        for (const n of [50, 0, -5, -50]) {
          const arrow = barArrow(bar, n, y, "first")
          expect(across(bar, arrow), `${String(width)} at ${String(left)}: ${String(n)}`).toBe(true)
        }
      }
    }
  })

  it("takes none in a chart, in either series of grouped bars, beside the bars that take one", () => {
    // Two series in a slot of 30 px: bars of 11 px; in one of 29.9 px, of 10.96 px.
    const values = { a: { atLeast: 120 }, b: { atLeast: -50 } }
    for (const [step, count] of [
      [30, 2],
      [29.9, 0],
    ] as const) {
      const wide = slots(4, 40, 40 + 4 * step)
      const points = [0, 1, 2, 3].map((i) => point(i, values))
      const arrows = barBounds(points, TWO, wide, y)
      expect(arrows, String(step)).toHaveLength(count * 4)
      const bar = barSlot(step, 2)
      arrows.forEach((arrow, k) => {
        const i = Math.floor(k / 2)
        const x = 40 + i * step + bar.offset + (k % 2) * (bar.width + bar.gap)
        expect(across({ x, width: bar.width }, arrow), `${String(step)} ${String(k)}`).toBe(true)
      })
    }
  })
})

describe("the room under a bar chart's plot", () => {
  it("is what the arrows under the bars' ends reach past the lowest tick's line, none else", () => {
    const end = barEnd(-100, y)
    expect(end).toBe(170)
    const arrows = (width: number) => [barArrow(span(60, width), -100, y, "first")]
    const drawn = (list: (BoundArrow | null)[]) => list.filter((a): a is BoundArrow => a !== null)
    // Inside a wide bar at the axis' foot the arrow keeps above the line.
    expect(footRoom(drawn([...arrows(24), arrowAbove(90, y(300))]), 170)).toBe(0)
    // Under a 12 px one its ground reaches 11 px past it: 2 px of gap, 8 and its ground.
    expect(footRoom(drawn(arrows(12)), 170)).toBe(11)
    expect(footRoom(drawn(arrows(12)), 170.4)).toBe(11)
    // A bar of 7.5 px, a month of days on a phone, draws no arrow, so it keeps none.
    expect(drawn(arrows(7.5))).toEqual([])
    expect(footRoom([], 170)).toBe(0)
  })
})

describe("a stack's arrows", () => {
  const parts: SlottedSeries[] = [
    ...TWO,
    { key: "incidents", label: "Open incidents", kind: "incident", slot: "incident" },
  ]
  const stack = stackOf("BarChart", { label: "Ended" }, "count", parts) as Stack
  const one = slots(1, 40, 140)

  it("stand over a whole that is a lower bound, whichever part is, and over an incident bar", () => {
    const [group] = stackGroups(
      stack,
      [point(0, { a: 60, b: { atLeast: 50 }, incidents: { atLeast: 2 } })],
      one,
      y,
    )
    const top = group?.parts.at(-1)?.top ?? 0
    const [stackBox, besideBox] = group?.boxes ?? []
    expect(group?.bounds).toEqual([
      arrowAbove(((stackBox?.left ?? 0) + (stackBox?.right ?? 0)) / 2, top),
      arrowAbove(((besideBox?.left ?? 0) + (besideBox?.right ?? 0)) / 2, barEnd(2, y)),
    ])
  })

  it("stand under an incident bar beside it below zero too short to hold one", () => {
    const [group] = stackGroups(
      stack,
      [point(0, { a: 60, b: 10, incidents: { atLeast: -5 } })],
      one,
      y,
    )
    const [, besideBox] = group?.boxes ?? []
    const [left, right] = [besideBox?.left ?? 0, besideBox?.right ?? 0]
    expect(group?.bounds).toEqual([barArrow({ x: left, width: right - left }, -5, y, "incident")])
    expect(group?.bounds[0]?.foot).toBe(132 + BOUND_GAP + PLOT_ARROW.height)
  })

  it("take none on a stack or an incident bar narrower than the arrow with its ground", () => {
    const values = { a: { atLeast: 60 }, b: 10, incidents: { atLeast: -50 } }
    // A stack and its incident bar in a slot of 30 px: 11 px each; in one of 29.9 px: 10 px each.
    for (const [step, count] of [
      [30, 2],
      [29.9, 0],
    ] as const) {
      const groups = stackGroups(
        stack,
        [0, 1, 2].map((i) => point(i, values)),
        slots(3, 40.3, 40.3 + 3 * step),
        y,
      )
      for (const group of groups) {
        expect(group.bounds, String(step)).toHaveLength(count)
        group.bounds.forEach((arrow, k) => {
          const box = group.boxes[k]
          const bar = { x: box?.left ?? 0, width: (box?.right ?? 0) - (box?.left ?? 0) }
          expect(across(bar, arrow), `${String(step)} ${String(k)}`).toBe(true)
        })
      }
    }
    // A month of stacks in 440 px: a stack and its incident bar 4 px wide, a stack alone 10 px.
    const month = Array.from({ length: 30 }, (_, i) => point(i, values))
    expect(stackGroups(stack, month, slots(30, 40, 440), y).flatMap((g) => g.bounds)).toEqual([])
    const lone = stackOf("BarChart", { label: "Ended" }, "count", TWO) as Stack
    expect(stackGroups(lone, month, slots(30, 40, 440), y).flatMap((g) => g.bounds)).toEqual([])
  })

  it("stand over the zero line where every part is 0 and one a lower bound, none where a part is unknown", () => {
    const [zero, unknown] = stackGroups(
      stack,
      [point(0, { a: { atLeast: 0 }, b: 0 }), point(1, { a: { atLeast: 40 }, b: null })],
      slots(2, 40, 240),
      y,
    )
    expect(zero?.parts).toEqual([])
    expect(zero?.bounds.map((arrow) => arrow.foot)).toEqual([Math.round(y(0)) - BOUND_GAP])
    expect(unknown?.bounds).toEqual([])
  })
})
