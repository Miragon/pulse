import { describe, expect, it } from "vitest"
import {
  domainOf,
  heightIn,
  heldAxes,
  heldRooms,
  ownSpan,
  sameAxis,
  sharedAxesOf,
  unitKeyOf,
  widen,
  type GroupedAxis,
} from "./chart-domain.js"

/**
 * A chart's value domain and the one value axis a `ChartGroup` gives its charts of one unit, as
 * pure rules: which domains a chart draws and which it refuses, the span a chart's own axis needs
 * (a lower bound at its bound, an unknown value not at all), which units share an axis, the spans
 * and the gutter a group shares, and the one height of a group.
 */

describe("domainOf", () => {
  it("reads none from nothing, a page's null included", () => {
    expect(domainOf("BarChart", undefined)).toBeNull()
    expect(domainOf("BarChart", null)).toBeNull()
  })

  it("reads a max of zero or more and a min of zero or less, min 0 by default", () => {
    expect(domainOf("BarChart", { max: 100 })).toEqual({ min: 0, max: 100 })
    expect(domainOf("BarChart", { max: 0, min: -50 })).toEqual({ min: -50, max: 0 })
    expect(domainOf("BarChart", { max: 120, min: -30 })).toEqual({ min: -30, max: 120 })
    // JSON writes none as null: no min, so 0.
    expect(domainOf("BarChart", { max: 10, min: null })).toEqual({ min: 0, max: 10 })
  })

  it.each([
    [{ max: -1 }, '{"max":-1}'],
    [{ max: 100, min: 5 }, '{"max":100,"min":5}'],
    [{ min: -5 }, '{"min":-5}'],
    [{ max: { atLeast: 100 } }, '{"max":{"atLeast":100}}'],
    [{ max: "100" }, '{"max":"100"}'],
    [{ max: Number.NaN }, '{"max":NaN}'],
    [{ max: Number.POSITIVE_INFINITY }, '{"max":Infinity}'],
    [100, "100"],
    [[0, 100], "[0,100]"],
  ])("refuses %j, naming it", (domain, named) => {
    expect(() => domainOf("LineChart", domain)).toThrow(
      new RangeError(
        `LineChart's domain is { max, min }, finite numbers in the chart's unit, max 0 or more and min 0 or less, never ${named}: the axis holds zero, so a bar always grows from the zero line.`,
      ),
    )
  })
})

describe("ownSpan", () => {
  it("spans the values, a lower bound at its bound, an unknown value not at all", () => {
    expect(ownSpan([12, { atLeast: 2000 }, null, "12" as never], [], null)).toEqual({
      min: 0,
      max: 2000,
    })
  })

  it("spans the references and the domain too, zero always inside", () => {
    expect(ownSpan([40, -5], [{ value: 90 }], null)).toEqual({ min: -5, max: 90 })
    expect(ownSpan([40], [], { min: -10, max: 100 })).toEqual({ min: -10, max: 100 })
    expect(ownSpan([], [], null)).toEqual({ min: 0, max: 0 })
    // A domain only widens: a value past it widens the span, never cut off.
    expect(ownSpan([150, -40], [], { min: -10, max: 100 })).toEqual({ min: -40, max: 150 })
  })
})

describe("unitKeyOf", () => {
  it("keeps counts, durations and percentages apart", () => {
    expect(new Set(["count", "duration", "percent"].map((u) => unitKeyOf(u as never))).size).toBe(3)
  })

  it("reads a number of the page's own by everything its axis is written in", () => {
    const euros = unitKeyOf({ number: { style: "currency", currency: "EUR" } })
    expect(unitKeyOf({ number: { currency: "EUR", style: "currency" } })).toBe(euros)
    expect(unitKeyOf({ number: { style: "currency", currency: "USD" } })).not.toBe(euros)
    const whole = { style: "currency", currency: "EUR", maximumFractionDigits: 0 } as const
    expect(unitKeyOf({ number: whole })).not.toBe(euros)
    // Decimal is the default style.
    expect(unitKeyOf({ number: {} })).toBe(unitKeyOf({ number: { style: "decimal" } }))
    expect(unitKeyOf({ number: {} })).not.toBe("count")
  })

  it("reads formats that write alike as one, their defaults resolved", () => {
    const euros = unitKeyOf({ number: { style: "currency", currency: "EUR" } })
    // Euros' own digits are 2, and Intl reads a currency code in any case.
    const named = { style: "currency", currency: "EUR", maximumFractionDigits: 2 } as const
    expect(unitKeyOf({ number: named })).toBe(euros)
    expect(unitKeyOf({ number: { style: "currency", currency: "eur" } })).toBe(euros)
    // A unit display is the unit style's alone, "short" by default.
    const display = { style: "currency", currency: "EUR", unitDisplay: "long" } as const
    expect(unitKeyOf({ number: display })).toBe(euros)
    const kilograms = unitKeyOf({ number: { style: "unit", unit: "kilogram" } })
    const short = { style: "unit", unit: "kilogram", unitDisplay: "short" } as const
    expect(unitKeyOf({ number: short })).toBe(kilograms)
    const long = { style: "unit", unit: "kilogram", unitDisplay: "long" } as const
    expect(unitKeyOf({ number: long })).not.toBe(kilograms)
    // A currency is the currency style's alone: a decimal with one writes plain numbers.
    expect(unitKeyOf({ number: { currency: "EUR" } })).toBe(unitKeyOf({ number: {} }))
  })

  it("throws for a unit no chart takes, as its axis would", () => {
    expect(() => unitKeyOf({ number: { style: "percent" } } as never)).toThrow(RangeError)
  })
})

describe("sharedAxesOf", () => {
  const axis = (unit: string, min: number, max: number, gutter: number): GroupedAxis => ({
    unit,
    span: { min, max },
    gutter,
    points: [],
    legend: 0,
  })

  /** The charts by their ids, in the order they came. */
  const held = (...axes: GroupedAxis[]) =>
    new Map(axes.map((chart, i) => [`chart${String(i)}`, chart]))

  it("shares nothing without a chart", () => {
    expect(sharedAxesOf(new Map())).toEqual({
      spans: new Map(),
      gutter: 0,
      points: new Map(),
      legend: 0,
    })
  })

  it("gives each unit the largest max and the smallest min, and every chart the widest gutter", () => {
    const shared = sharedAxesOf(
      held(
        axis("count", 0, 120, 28),
        axis("count", -30, 80, 36),
        axis("duration", 0, 600_000, 44),
        axis("count", 0, 2000, 40),
      ),
    )
    expect(shared.spans).toEqual(
      new Map([
        ["count", { min: -30, max: 2000 }],
        ["duration", { min: 0, max: 600_000 }],
      ]),
    )
    expect(shared.gutter).toBe(44)
  })

  it("hands each chart's points by its id in the order they came, and the tallest legend", () => {
    const north = [{ key: "d0", label: "Nov 20" }]
    const south = [{ key: "d1", label: "Nov 21" }]
    const shared = sharedAxesOf(
      held(
        { ...axis("count", 0, 10, 20), points: north, legend: 20 },
        { ...axis("duration", 0, 10, 20), points: south, legend: 38 },
      ),
    )
    // Each chart joins them with its own points as it draws them now (pointsInGroup).
    expect([...shared.points]).toEqual([
      ["chart0", north],
      ["chart1", south],
    ])
    expect(shared.legend).toBe(38)
  })

  it("widens a span both ways", () => {
    expect(widen({ min: -5, max: 10 }, { min: -1, max: 40 })).toEqual({ min: -5, max: 40 })
  })
})

describe("sameAxis and heldAxes", () => {
  const north: GroupedAxis = {
    unit: "count",
    span: { min: 0, max: 40 },
    gutter: 28,
    points: [{ key: "d0", label: "Nov 20", description: "Thursday" }],
    legend: 0,
  }

  it("tells an axis the group holds from one that changed", () => {
    expect(sameAxis(undefined, north)).toBe(false)
    expect(sameAxis(north, { ...north, points: [...north.points] })).toBe(true)
    expect(sameAxis(north, { ...north, legend: 20 })).toBe(false)
    expect(sameAxis(north, { ...north, span: { min: -5, max: 40 } })).toBe(false)
    expect(sameAxis(north, { ...north, points: [{ key: "d0", label: "Nov 20" }] })).toBe(false)
  })

  it("keeps the same map where nothing changed, so nothing draws again", () => {
    const held = heldAxes(new Map(), "north", north)
    expect(held.get("north")).toBe(north)
    expect(heldAxes(held, "north", { ...north })).toBe(held)
    expect(heldAxes(held, "south", undefined)).toBe(held)
    const moved = heldAxes(held, "north", { ...north, gutter: 36 })
    expect(moved).not.toBe(held)
    expect(moved.get("north")?.gutter).toBe(36)
    expect(heldAxes(moved, "north", undefined).size).toBe(0)
  })

  it("holds each plot's room under its lowest tick the same way, and drops a plot that leaves", () => {
    const held = heldRooms(new Map(), "net", 11)
    expect(held.get("net")).toBe(11)
    expect(heldRooms(held, "net", 11)).toBe(held)
    expect(heldRooms(held, "orders", undefined)).toBe(held)
    expect(heldRooms(held, "net", 0).get("net")).toBe(0)
    expect(heldRooms(held, "net", undefined).size).toBe(0)
  })
})

describe("heightIn", () => {
  it("is the chart's own outside a group, 160 by default", () => {
    expect(heightIn("BarChart", undefined, undefined)).toBe(160)
    expect(heightIn("BarChart", 240, undefined)).toBe(240)
  })

  it("is the group's in a group, which the chart's own may repeat", () => {
    expect(heightIn("BarChart", undefined, 200)).toBe(200)
    expect(heightIn("BarChart", 200, 200)).toBe(200)
  })

  it("reads a page's null as none, alone and in a group", () => {
    expect(heightIn("BarChart", null, undefined)).toBe(160)
    expect(heightIn("BarChart", null, 200)).toBe(200)
  })

  it("refuses another height in a group, naming both", () => {
    expect(() => heightIn("LineChart", 240, 160)).toThrow(
      new RangeError(
        "LineChart in a ChartGroup draws at the group's height, 160 px, never 240: one value axis needs one height. Set the ChartGroup's height.",
      ),
    )
  })
})
