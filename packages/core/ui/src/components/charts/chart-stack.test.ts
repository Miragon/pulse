import { describe, expect, it } from "vitest"
import type { ChartPoint, ChartSeries } from "../../format/chart-types.js"
import { scaleY, slots } from "./chart-layout.js"
import { slotSeries } from "./chart-series.js"
import {
  figuresOf,
  STACK_GAP,
  stackGroups,
  stackOf,
  stackParts,
  wholeOf,
  type Stack,
  type StackGroup,
} from "./chart-stack.js"

/**
 * A bar chart's stack without a render: what it refuses, the whole it says of each point (exact,
 * at least or unknown, never a sum that leaves an unknown part out) and where its parts lie, the
 * first on the zero line, the next on it with 2 px of the surface between them.
 */

const SERIES: ChartSeries[] = [
  { key: "incidents", label: "Open incidents", kind: "incident" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
]
const slotted = slotSeries("BarChart", SERIES)
const stack = stackOf("BarChart", { label: "Ended" }, "count", slotted) as Stack
const at = (values: ChartPoint["values"], key = "d1"): ChartPoint => ({ key, label: key, values })

/** The plot of the tests: 0 at y 170, 100 at y 10 (1.6 px a count). */
const y = scaleY({ min: 0, max: 100 }, 170, 160)

/** Every number of a path's outline, in its order. */
const numbersOf = (d: string) => [...d.matchAll(/-?[\d.]+/g)].map(([n]) => Number(n))
/** A part's base, where its outline starts (`M x base`). */
const baseOf = (d: string) => numbersOf(d)[1]

describe("stackOf", () => {
  it("draws none without a stack, and parts the ramp's series, incidents beside them", () => {
    expect(stackOf("BarChart", undefined, "count", slotted)).toBeNull()
    expect(stackOf("BarChart", null, "count", slotted)).toBeNull()
    expect(stack.parts.map((s) => [s.key, s.slot])).toEqual([
      ["completed", "first"],
      ["cancelled", "second"],
    ])
    expect(stack.beside.map((s) => s.key)).toEqual(["incidents"])
    expect(stack).toMatchObject({ label: "Ended", key: "whole" })
  })

  it("keys the whole with a key no series takes", () => {
    const series = slotSeries("BarChart", [
      { key: "whole", label: "Whole" },
      { key: "whole_", label: "Whole too" },
    ])
    expect(stackOf("BarChart", { label: "All" }, "count", series)?.key).toBe("whole__")
  })

  it.each([
    [{}, "{}"],
    [{ label: "  " }, '{"label":"  "}'],
    ["Ended", '"Ended"'],
    [true, "true"],
  ])("refuses %j, which names no whole", (given, named) => {
    expect(() => stackOf("BarChart", given, "count", slotted)).toThrow(
      new RangeError(
        `BarChart's stack is { label }, the name of the whole its parts make up, never ${named}.`,
      ),
    )
  })

  it.each([
    ["duration", '"duration"'],
    ["percent", '"percent"'],
    [
      { number: { style: "currency", currency: "EUR" } },
      '{"number":{"style":"currency","currency":"EUR"}}',
    ],
  ] as const)("refuses a stack of %j: counts only", (unit, named) => {
    expect(() => stackOf("BarChart", { label: "Ended" }, unit, slotted)).toThrow(
      `BarChart stacks counts only, never the unit ${named}: only counts of disjoint parts add up to their whole. Draw the series unstacked.`,
    )
  })

  it("refuses a stack with no series on the ramp: a red series is never a part", () => {
    expect(() =>
      stackOf("BarChart", { label: "Ended" }, "count", slotSeries("BarChart", [SERIES[0]])),
    ).toThrow(/has none: a red series, open incidents or the page's alarm, is never a part\.$/)
  })
})

describe("wholeOf", () => {
  it("adds exact parts, an unknown key and an incident series no part of it", () => {
    expect(wholeOf("BarChart", stack, at({ completed: 60, cancelled: 50, incidents: 9 }))).toBe(110)
    expect(wholeOf("BarChart", stack, at({ completed: 60, cancelled: -0 }))).toBe(60)
    expect(wholeOf("BarChart", stack, at({ completed: 60 }))).toBeNull()
  })

  it("says at least the bounds' sum while a part is a lower bound", () => {
    expect(wholeOf("BarChart", stack, at({ completed: { atLeast: 2000 }, cancelled: 50 }))).toEqual(
      {
        atLeast: 2050,
      },
    )
  })

  it("says unknown while a part is, never a sum that leaves it out, beside a bound too", () => {
    for (const cancelled of [null, Number.NaN, "12", undefined]) {
      const values = { completed: { atLeast: 2000 }, cancelled } as unknown as ChartPoint["values"]
      expect(wholeOf("BarChart", stack, at(values))).toBeNull()
    }
  })

  it("says unknown where the sum runs past every number", () => {
    const huge = { completed: Number.MAX_VALUE, cancelled: Number.MAX_VALUE }
    expect(wholeOf("BarChart", stack, at(huge))).toBeNull()
  })

  it.each([
    [-3, "-3"],
    [{ atLeast: -5 }, '{"atLeast":-5}'],
  ])("refuses a part of %j, no part of a whole, naming its series and point", (value, named) => {
    expect(() =>
      wholeOf("BarChart", stack, at({ completed: 4, cancelled: value }, "nov3")),
    ).toThrow(
      new RangeError(
        `BarChart stacks counts of zero or more, never ${named} (the series "cancelled" at the point "nov3"): a part below zero is no part of a whole. Draw the series unstacked.`,
      ),
    )
  })
})

describe("figuresOf", () => {
  const points = [at({ completed: 60, cancelled: 50, incidents: 2 }), at({ completed: 7 }, "d2")]

  it("lists each series' value without a stack, the axis over them all", () => {
    const figures = figuresOf("BarChart", slotted, points, null)
    expect(figures.columns).toBe(slotted)
    expect(figures.points).toBe(points)
    expect(figures.spanned).toEqual(["incidents", "completed", "cancelled"])
  })

  it("lists the parts, the whole after them and the incidents, the axis over wholes", () => {
    const figures = figuresOf("BarChart", slotted, points, stack)
    expect(figures.columns.map((c) => [c.label, c.slot])).toEqual([
      ["Completed", "first"],
      ["Cancelled", "second"],
      ["Ended", null],
      ["Open incidents", "danger"],
    ])
    expect(figures.points.map((p) => p.values.whole)).toEqual([110, null])
    expect(figures.points[0]?.values).toMatchObject({ completed: 60, cancelled: 50 })
    expect(figures.spanned).toEqual(["whole", "incidents"])
  })
})

describe("stackParts", () => {
  const bar = { x: 20, width: 24 }
  const parts = (values: ChartPoint["values"]) => stackParts(stack, at(values), bar, y)

  it("stands the first part on the zero line and the second on it, 2 px of surface between", () => {
    const [first, second] = parts({ completed: 40, cancelled: 30 })
    // The zero line's upper edge at 170; 40 counts reach y 106, 70 counts y 58.
    expect(first).toMatchObject({ key: "completed", slot: "first", top: 106 })
    expect(baseOf(first?.d ?? "")).toBe(170)
    expect(second).toMatchObject({ key: "cancelled", slot: "second", top: 58 })
    // Its outline starts half a pixel above the gap: forced colours' 1 px edge lies inside it.
    expect(baseOf(second?.d ?? "")).toBe(106 - STACK_GAP - 0.5)
    // The end between the parts is square, the stack's end rounded as a bar's.
    expect(first?.d).not.toContain("A")
    expect(second?.d).toContain("A")
  })

  it("draws the bar of its whole: equal wholes share one top, the gap taken from the first part", () => {
    // 0 at y 200, 1,000 at y 10 (0.19 px a count): a second part a few counts tall.
    const tall = scaleY({ min: 0, max: 1000 }, 200, 190)
    for (const [completed, cancelled] of [
      [1000, 0],
      [999, 1],
      [995, 5],
      [990, 10],
      [500, 3],
    ] as const) {
      const drawn = stackParts(stack, at({ completed, cancelled }), bar, tall)
      expect(drawn.at(-1)?.top, `${String(completed)} + ${String(cancelled)}`).toBe(
        tall(completed + cancelled),
      )
    }
    // The second part keeps a pixel and the gap under it; the first part gives up the room.
    const [first, second] = stackParts(stack, at({ completed: 999, cancelled: 1 }), bar, tall)
    expect(first).toMatchObject({ key: "completed", top: 14 })
    expect(baseOf(second?.d ?? "")).toBe(14 - STACK_GAP - 0.5)
    expect(second?.top).toBe(10)
  })

  it("draws a whole too short to hold its parts apart as one bar in its larger part's slot", () => {
    // The whole a pixel past the zero line: no room for two parts and the gap between them.
    expect(parts({ completed: 0.1, cancelled: 0.1 })).toEqual([
      expect.objectContaining({ key: "completed", slot: "first", top: 169 }),
    ])
    expect(parts({ completed: 0.5, cancelled: 1.5 })).toEqual([
      expect.objectContaining({ key: "cancelled", slot: "second", top: y(2) }),
    ])
    const [only] = parts({ completed: 0.5, cancelled: 1.5 })
    expect(baseOf(only?.d ?? "")).toBe(170)
    // 4.5 px hold a pixel of each part and the gap: two parts again.
    expect(parts({ completed: 1, cancelled: 1.85 }).map((p) => p.slot)).toEqual(["first", "second"])
  })

  it("draws a part of 0 not at all and leaves no gap for it, the other one a bar", () => {
    const [only] = parts({ completed: 0, cancelled: 30 })
    expect(parts({ completed: 0, cancelled: 30 })).toHaveLength(1)
    expect(only).toMatchObject({ slot: "second", top: y(30) })
    expect(baseOf(only?.d ?? "")).toBe(170)
    expect(parts({ completed: 40, cancelled: 0 }).map((p) => p.d)).toEqual([
      expect.stringContaining("A"),
    ])
  })

  it("draws a lower bound to its bound, and nothing at all while a part is unknown", () => {
    expect(parts({ completed: { atLeast: 40 }, cancelled: 30 }).map((p) => p.top)).toEqual([
      106, 58,
    ])
    expect(parts({ completed: 40, cancelled: null })).toEqual([])
    expect(parts({ completed: null, cancelled: 30 })).toEqual([])
  })
})

describe("stackGroups", () => {
  const geometry = slots(2, 40, 240)
  const points = [at({ completed: 40, cancelled: 30, incidents: 5 }), at({ incidents: -5 }, "d2")]

  it("puts each incident bar beside the stack, the boxes the stack's and the bars'", () => {
    const [group] = stackGroups(stack, points, geometry, y)
    expect(group?.parts.map((p) => p.key)).toEqual(["completed", "cancelled"])
    expect(group?.beside.map((b) => [b.key, b.slot])).toEqual([["incidents", "danger"]])
    const [stacked, beside] = group?.boxes ?? []
    expect(stacked).toMatchObject({ top: 58, bottom: 170 })
    expect(beside).toMatchObject({ top: y(5), bottom: 170 })
    expect((beside?.left ?? 0) - (stacked?.right ?? 0)).toBe(2)
  })

  it("draws an incident bar beside an unknown stack, down from the zero line below zero", () => {
    const [, group] = stackGroups(stack, points, geometry, y)
    expect(group?.parts).toEqual([])
    expect(group?.boxes).toEqual([expect.objectContaining({ top: 170, bottom: y(-5) })])
  })

  it("never tops an incident bar beside it with a smaller whole", () => {
    const wide = scaleY({ min: 0, max: 10_000 }, 200, 190)
    const [group] = stackGroups(
      stack,
      [at({ completed: 1, cancelled: 1, incidents: 200 })],
      geometry,
      wide,
    )
    const [stacked, beside] = group?.boxes ?? []
    expect(stacked?.top).toBe(199)
    expect(beside?.top).toBe(wide(200))
    expect(stacked?.top ?? 0).toBeGreaterThan(beside?.top ?? 0)
  })

  it("puts every bar on whole pixels, neighbours sharing none wherever a point has a pixel a bar", () => {
    const month = Array.from({ length: 120 }, (_, i) =>
      at({ completed: 40, cancelled: 30, incidents: 5 }, `d${String(i)}`),
    )
    // 120 points in 300 px: 2.5 px a point, a stack and its incident bar 1.25 px each.
    const boxes = stackGroups(stack, month, slots(120, 40, 340), y).flatMap((g) => g.boxes)
    expect(boxes).toHaveLength(240)
    boxes.forEach((box, i) => {
      expect([box.left, box.right].every(Number.isInteger), `box ${String(i)}`).toBe(true)
      expect(box.right - box.left, `box ${String(i)}`).toBeGreaterThanOrEqual(1)
      expect(box.left, `box ${String(i)}`).toBeGreaterThanOrEqual(boxes[i - 1]?.right ?? 40)
    })
  })

  /** Two weeks, a month, 90 and 150 days and a year in the plots of a phone, a tablet, a screen. */
  const DENSITIES = [14, 30, 90, 150, 365].flatMap((count) =>
    [280, 320, 680, 1200].map((width) => [count, width] as const),
  )
  /** The stack without the incident series: the stack alone in its slot. */
  const alone = stackOf("BarChart", { label: "Ended" }, "count", slotted.slice(1)) as Stack
  /** A group's shape: each box's place from the group's left edge and its width. */
  const shapeOf = ({ boxes }: StackGroup) =>
    boxes.map((box) => [box.left - (boxes[0]?.left ?? 0), box.right - box.left].join()).join(" ")

  it.each(DENSITIES)(
    "draws every bar of %i points in %i px one width, each group the same shape",
    (count, width) => {
      const days = Array.from({ length: count }, (_, i) =>
        at({ completed: 40 + (i % 3), cancelled: 30, incidents: 5 }, `d${String(i)}`),
      )
      const geometry = slots(count, 40, 40 + width)
      for (const drawn of [stack, alone]) {
        const groups = stackGroups(drawn, days, geometry, y)
        const named = drawn === stack ? "with incidents" : "alone"
        // One shape: the stack and each incident bar one width, the gap between them one width.
        expect(new Set(groups.map(shapeOf)).size, named).toBe(1)
        groups.forEach((group, i) => {
          const [own = { left: 0, right: 0 }] = group.boxes
          const end = group.boxes.at(-1)?.right ?? 0
          // On whole pixels, centred in its slot, its parts' outlines on its box.
          expect([own.left, end].every(Number.isInteger), named).toBe(true)
          expect(Math.abs((own.left + end) / 2 - geometry.center(i)), named).toBeLessThanOrEqual(
            0.5,
          )
          for (const part of group.parts) expect(numbersOf(part.d)[0], named).toBe(own.left)
        })
        // While a point has a pixel a bar, no bar starts before the one before it ends.
        if (geometry.step < 1 + drawn.beside.length) continue
        const boxes = groups.flatMap((g) => g.boxes)
        expect(
          boxes.filter((box, i) => box.left < (boxes[i - 1]?.right ?? 40)),
          named,
        ).toEqual([])
      }
    },
  )

  it("lets neighbours cover each other below a pixel a bar, as unstacked bars do", () => {
    // A year of days in 320 px: 0.88 px a point for a stack and its incident bar.
    const year = Array.from({ length: 365 }, (_, i) =>
      at({ completed: 40, cancelled: 30, incidents: 5 }, `d${String(i)}`),
    )
    const groups = stackGroups(stack, year, slots(365, 40, 360), y)
    expect(groups).toHaveLength(365)
    const boxes = groups.flatMap((g) => g.boxes)
    expect(boxes.some((box, i) => box.left < (boxes[i - 1]?.right ?? 0))).toBe(true)
  })

  it("draws no incident bar for none, and no box or arrow where nothing is drawn", () => {
    const [group] = stackGroups(
      stack,
      [at({ completed: 0, cancelled: 0, incidents: 0 })],
      geometry,
      y,
    )
    expect(group).toEqual({ parts: [], beside: [], boxes: [], bounds: [] })
  })
})
