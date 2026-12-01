import { describe, expect, it } from "vitest"
import type { ChartReference } from "../../format/chart-types.js"
import { referencesOf } from "./reference-check.js"

/**
 * The references a chart draws, and the refusal of one it cannot draw, which a page without
 * types can pass: a RangeError that names what it got and what a chart takes, never a line drawn
 * where nobody knows the value and never an error that names nothing.
 */

const SAYS = (chart: string, named: string) =>
  new RangeError(
    `${chart}'s reference is { value, label }, a finite number in the chart's unit and its words, never ${named}: a lower bound or an unknown value has no line to draw, and a line without words says nothing.`,
  )

describe("a reference a chart cannot draw", () => {
  it("draws none by default, or for a page's null, and passes those it can", () => {
    expect(referencesOf("BarChart", undefined)).toEqual([])
    expect(referencesOf("BarChart", null)).toEqual([])
    const references = [{ value: -2.5, label: "Floor" }]
    expect(referencesOf("BarChart", references)).toBe(references)
  })

  it.each([
    [{ value: { atLeast: 500 }, label: "Target" }, '{"value":{"atLeast":500},"label":"Target"}'],
    [{ value: null, label: "Target" }, '{"value":null,"label":"Target"}'],
    [{ value: "500", label: "Target" }, '{"value":"500","label":"Target"}'],
    [{ value: Number.NaN, label: "Target" }, '{"value":NaN,"label":"Target"}'],
    [{ value: Number.POSITIVE_INFINITY, label: "Limit" }, '{"value":Infinity,"label":"Limit"}'],
    [{ value: 500n, label: "Target" }, '{"value":500n,"label":"Target"}'],
    [{ value: 500, label: " " }, '{"value":500,"label":" "}'],
    [{ value: 500 }, '{"value":500}'],
    [undefined, "undefined"],
    [Symbol("target"), "symbol"],
  ])("refuses %s, naming it and what a chart takes", (reference, named) => {
    const references = [{ value: 1, label: "Fine" }, reference] as unknown as ChartReference[]
    expect(() => referencesOf("LineChart", references)).toThrow(SAYS("LineChart", named))
  })

  it("names a reference that holds itself, which JSON cannot write", () => {
    const self: Record<string, unknown> = { value: 500, label: 7 }
    self.self = self
    expect(() => referencesOf("BarChart", [self])).toThrow(
      SAYS("BarChart", "a value that holds itself"),
    )
  })

  it("refuses references that are not a list, one reference alone say, naming what it got", () => {
    for (const [given, named] of [
      [{ value: 500, label: "Target" }, '{"value":500,"label":"Target"}'],
      ["500", '"500"'],
      [500, "500"],
      [Number.NaN, "NaN"],
      [500n, "500n"],
    ] as const) {
      expect(() => referencesOf("BarChart", given)).toThrow(
        new RangeError(
          `BarChart takes its references as a list, [{ value, label }, …], never ${named}.`,
        ),
      )
    }
  })
})
