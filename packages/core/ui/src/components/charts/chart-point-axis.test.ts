import { describe, expect, it } from "vitest"
import type { ChartPoint } from "../../format/chart-types.js"
import { axisFor, joinAxis, pointsInGroup, type AxisPoint } from "./chart-point-axis.js"

/**
 * The one point axis of a `ChartGroup`, as pure rules: the charts' points joined by key in the one
 * order they keep, the first key that finds no one place when no order joins them, the axis a
 * chart lies on with its own points as it draws them now (none where they join no order with those
 * before it), and a chart's points laid on it, a point it lacks unknown, a key twice refused.
 */

/** Points of these keys, each labelled by its key. */
const keys = (...names: string[]): AxisPoint[] => names.map((key) => ({ key, label: key }))
const keysOf = (joined: ReturnType<typeof joinAxis>) =>
  Array.isArray(joined) ? joined.map((point) => point.key) : joined

describe("joinAxis", () => {
  it("joins nothing to a chart's own points, and a chart of none to the axis", () => {
    expect(keysOf(joinAxis([], keys("d0", "d1")))).toEqual(["d0", "d1"])
    expect(keysOf(joinAxis(keys("d0", "d1"), []))).toEqual(["d0", "d1"])
  })

  it("puts a day a chart lacks where the other chart has it", () => {
    expect(keysOf(joinAxis(keys("d0", "d1", "d2", "d3"), keys("d0", "d1", "d3")))).toEqual([
      "d0",
      "d1",
      "d2",
      "d3",
    ])
    expect(keysOf(joinAxis(keys("d0", "d1", "d3"), keys("d0", "d1", "d2", "d3")))).toEqual([
      "d0",
      "d1",
      "d2",
      "d3",
    ])
  })

  it("joins days each chart lacks apart, before, between and after the days both have", () => {
    expect(keysOf(joinAxis(keys("d1", "d3", "d4"), keys("d0", "d1", "d2", "d3")))).toEqual([
      "d0",
      "d1",
      "d2",
      "d3",
      "d4",
    ])
  })

  it("keeps the axis' names for its own keys", () => {
    const axis = [{ key: "d0", label: "Nov 20", description: "Thursday, Nov 20" }]
    expect(joinAxis(axis, [{ key: "d0", label: "20 Nov" }])).toEqual(axis)
  })

  it.each([
    ["a key twice", keys("d0", "d1", "d2"), keys("d0", "d1", "d1"), "d1"],
    ["keys in another order", keys("d0", "d1", "d2"), keys("d0", "d2", "d1"), "d1"],
    ["keys of both between the same two", keys("d0", "d1", "d3"), keys("d0", "d2", "d3"), "d2"],
    ["keys of both after the last", keys("d0", "d1"), keys("d0", "d2"), "d2"],
    ["keys of both and none in common", keys("low", "high"), keys("mail", "phone"), "mail"],
  ])("finds no one place for %s, naming the first key", (_, axis, points, key) => {
    expect(joinAxis(axis, points)).toEqual({ misplaced: key })
  })
})

describe("axisFor", () => {
  /** Each chart's points by its id, in the order the charts came. */
  const charts = (...entries: [string, AxisPoint[]][]) => new Map(entries)
  const keysFor = (...args: Parameters<typeof axisFor>) => axisFor(...args)?.map((p) => p.key)

  it("joins every chart's points in the order the charts came, a chart not yet held last", () => {
    const held = charts(["north", keys("d0", "d2")], ["south", keys("d0", "d1", "d2")])
    expect(keysFor(held, "north", keys("d0", "d2"))).toEqual(["d0", "d1", "d2"])
    expect(keysFor(held, "east", keys("d2", "d3"))).toEqual(["d0", "d1", "d2", "d3"])
  })

  it("stands a chart's points as it draws them now in its place, never as the group held them", () => {
    // A refresh brings a group of one's points in a new order, or every chart's on new days.
    expect(keysFor(charts(["top", keys("a", "b", "c")]), "top", keys("b", "a", "c"))).toEqual([
      "b",
      "a",
      "c",
    ])
    const week = charts(["north", keys("d0", "d1")], ["south", keys("d0", "d1")])
    expect(keysFor(week, "north", keys("d7", "d8"))).toEqual(["d7", "d8"])
  })

  it("lays none for a chart whose points join no order with those before it", () => {
    const held = charts(
      ["north", keys("d0", "d1", "d2")],
      ["south", keys("d2", "d1", "d0")],
      ["east", keys("d0", "d2")],
    )
    expect(axisFor(held, "south", keys("d2", "d1", "d0"))).toBeUndefined()
    // The charts before and after it still join each other.
    expect(keysFor(held, "north", keys("d0", "d1", "d2"))).toEqual(["d0", "d1", "d2"])
    expect(keysFor(held, "east", keys("d0", "d2"))).toEqual(["d0", "d1", "d2"])
    expect(axisFor(held, "west", keys("d8", "d9"))).toBeUndefined()
  })
})

describe("pointsInGroup", () => {
  const points: ChartPoint[] = [
    { key: "d0", label: "Nov 20", values: { orders: 4 } },
    { key: "d2", label: "Nov 22", values: { orders: 7 } },
  ]
  const group = (...charts: AxisPoint[][]) =>
    new Map(charts.map((axis, i) => [`chart${String(i)}`, axis]))

  it("keeps a chart's points as they are outside a group, with nothing to add, or joining none", () => {
    expect(pointsInGroup("BarChart", undefined, "own", points)).toBe(points)
    expect(pointsInGroup("BarChart", group(keys("d0", "d2")), "own", points)).toBe(points)
    expect(pointsInGroup("BarChart", group(), "own", points)).toBe(points)
    expect(pointsInGroup("BarChart", group(keys("d2", "d0")), "own", points)).toBe(points)
  })

  it("lays a point it lacks as the axis names it, its values unknown", () => {
    const axis = [
      { key: "d0", label: "Nov 20" },
      { key: "d1", label: "Nov 21", description: "Friday, Nov 21" },
      { key: "d2", label: "Nov 22" },
    ]
    expect(pointsInGroup("LineChart", group(axis), "own", points)).toEqual([
      points[0],
      { key: "d1", label: "Nov 21", description: "Friday, Nov 21", values: {} },
      points[1],
    ])
  })

  it("throws for a key twice in a group, a group of one too, naming the key", () => {
    const twice = [...points, { key: "d0", label: "Nov 20", values: {} }]
    expect(pointsInGroup("BarChart", undefined, "own", twice)).toBe(twice)
    expect(() => pointsInGroup("BarChart", group(), "own", twice)).toThrow(
      new RangeError(
        "BarChart in a ChartGroup takes each point's key once, never \"d0\" twice: a point stands at one place on the group's one point axis.",
      ),
    )
  })
})
