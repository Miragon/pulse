import { describe, expect, it } from "vitest"
import { rampSeriesFindings, type ChartSeries } from "../../format/index.js"
import { ROLE_CONTRAST_PAIRS } from "../../testing/index.js"
import { rules } from "../../theme/theme-css.test-support.js"
import { compiled } from "../bar-css.test-support.js"
import {
  BAR_FILL,
  BOUND_CUT_FILL,
  BOUND_FILL,
  BOUND_MARK,
  BOUND_ON_MARK,
  DOT_FILL,
  LINE_DASH,
  LINE_STROKE,
  LINE_WIDTH,
  METER_FILL,
  PLOT,
  REFERENCE_DASH,
  slotSeries,
} from "./chart-series.js"

describe("slotSeries", () => {
  it("gives the ramp's steps in order and incidents the danger tone, wherever they stand", () => {
    expect(
      slotSeries("BarChart", [
        { key: "incidents", label: "Incidents", kind: "incident" },
        { key: "started", label: "Started" },
        { key: "ended", label: "Ended" },
      ]).map((s) => s.slot),
    ).toEqual(["danger", "first", "second"])
  })

  it("refuses a third series on the ramp and names it, in the words of the ramp check", () => {
    const series = [
      { key: "a", label: "A" },
      { key: "b", label: "B" },
      { key: "c", label: "C" },
    ]
    const [finding] = rampSeriesFindings(series, "LineChart")
    expect(finding?.message).toMatch(/LineChart draws at most 2 series on the blue ramp.*"c"/)
    expect(() => slotSeries("LineChart", series)).toThrow(new RangeError(finding?.message))
  })

  it("draws the page's alarm on the danger slot, as an incident series, outside the ramp", () => {
    expect(
      slotSeries("LineChart", [
        { key: "shipped", label: "Shipped" },
        { key: "late", label: "Late", kind: "alarm" },
        { key: "returned", label: "Returned" },
      ]).map((s) => s.slot),
    ).toEqual(["first", "danger", "second"])
  })

  it("refuses the page's alarm beside open incidents, in the words of the ramp check", () => {
    const series: ChartSeries[] = [
      { key: "late", label: "Late", kind: "alarm" },
      { key: "incidents", label: "Open incidents", kind: "incident" },
    ]
    const [finding] = rampSeriesFindings(series, "BarChart")
    expect(finding?.rule).toBe("red")
    expect(() => slotSeries("BarChart", series)).toThrow(new RangeError(finding?.message))
  })

  it("draws a kind it does not know on the ramp, where the ramp check names it", () => {
    const series = [{ key: "late", label: "Late", kind: "danger" }] as unknown as ChartSeries[]
    expect(slotSeries("BarChart", series).map((s) => s.slot)).toEqual(["first"])
    expect(rampSeriesFindings(series).map((f) => f.rule)).toEqual(["kind"])
  })
})

/**
 * Every class a chart draws with compiles over the kit's theme to what it promises: the ramp's
 * roles, the danger tone, and under forced colours the system colours the browser does not set
 * on an SVG by itself. A typo in a class would style nothing, silently.
 */
describe("the marks' classes", () => {
  const classes = [
    ...Object.values(BAR_FILL),
    ...Object.values(LINE_STROKE),
    ...Object.values(DOT_FILL),
    ...Object.values(METER_FILL),
    ...Object.values(PLOT),
    LINE_WIDTH,
    BOUND_MARK,
    BOUND_ON_MARK,
  ].flatMap((c) => c.split(/\s+/))

  it("each compile to a rule", async () => {
    const css = await compiled(classes)
    const missing = [...new Set(classes)].filter((c) => {
      const selector = c.replace(/[[\]():.]/g, (ch) => `\\${ch}`)
      return !css.includes(`.${selector}`)
    })
    expect(missing).toEqual([])
  })

  it("paint the ramp, the danger tone and the system colours under forced colours", async () => {
    const css = await compiled(classes)
    for (const fragment of [
      "fill: var(--chart-1)",
      "fill: var(--chart-2)",
      "stroke: var(--chart-1)",
      "fill: var(--danger)",
      "background-color: var(--chart-1)",
      "background-color: var(--danger)",
      "stroke-width: 2",
      "@media (forced-colors: active)",
      "fill: CanvasText",
      "fill: Highlight",
      "stroke: CanvasText",
      "fill: GrayText",
    ]) {
      expect(css, fragment).toContain(fragment)
    }
  })
})

describe("the hovered bars' band", () => {
  it("is a surface the series and the incidents' red are measured 3:1 on", () => {
    const role = /(?:^|\s)fill-([a-z][\w-]*)/.exec(PLOT.band)?.[1]
    const surfaces = ROLE_CONTRAST_PAIRS.filter((pair) => pair.label.startsWith("chart mark"))
      .filter((pair) => ["--chart-1", "--chart-2", "--danger"].includes(pair.fg))
      .map((pair) => pair.bg)
    expect(surfaces.filter((bg) => bg === `--${String(role)}`)).toHaveLength(3)
  })
})

describe("a reference line", () => {
  it("takes a dash no series takes, on the zero line's neutral hairline", () => {
    expect(Object.values(LINE_DASH)).not.toContain(REFERENCE_DASH)
    expect(REFERENCE_DASH).toMatch(/^\d+ \d+$/)
    // The muted foreground, CanvasText under forced colours: no ramp step, no tone, no red.
    expect(PLOT.reference).toBe(PLOT.zero)
    expect(PLOT.reference).not.toMatch(/chart-|danger|warning|success|info|Highlight/)
  })

  it("lies on a ground of the surface its own pixel row high, in classes the plot has", () => {
    // The ring's surface one row high, as the line: the row beside it, the zero line's too, keeps
    // its ink, and no class is new to the stylesheet.
    const ground = PLOT.ground.split(" ")
    expect(ground).toEqual(["stroke-card", "stroke-1", "forced-colors:stroke-[Canvas]"])
    const known = new Set(`${PLOT.ring} ${PLOT.grid}`.split(" "))
    expect(ground.filter((name) => !known.has(name))).toEqual([])
  })
})

describe("a lower bound's arrow", () => {
  /** A class's colour under forced colours, `fill` or `stroke`: the system colour it names. */
  const forced = (classes: string, paint: "fill" | "stroke") =>
    new RegExp(`forced-colors:${paint}-\\[(\\w+)\\]`).exec(classes)?.[1]

  it("fills in the foreground, a role no slot takes, never a ramp step, a tone or green", () => {
    expect(BOUND_FILL).toBe("var(--foreground)")
    for (const slot of [...Object.values(BAR_FILL), ...Object.values(LINE_STROKE)]) {
      expect(slot).not.toContain("foreground")
    }
    expect(`${BOUND_FILL} ${BOUND_MARK}`).not.toMatch(/chart-|danger|warning|success|info/)
  })

  it("fills under forced colours in GrayText, a system colour no slot paints a mark in", () => {
    expect(forced(BOUND_MARK, "fill")).toBe("GrayText")
    const slots = [...Object.values(BAR_FILL), ...Object.values(LINE_STROKE)].flatMap((c) => [
      forced(c, "fill"),
      forced(c, "stroke"),
    ])
    expect(slots).not.toContain("GrayText")
    expect(new Set(slots)).toEqual(new Set(["CanvasText", "Canvas", "Highlight", undefined]))
  })

  it("lies on a ground of the surface, the ring's classes, never hollow", () => {
    // The ring's surface as its stroke, painted under its fill: 1 px of the card around it.
    expect(BOUND_MARK.split(" ").slice(0, 3)).toEqual(PLOT.ring.split(" "))
    expect(BOUND_MARK).not.toMatch(/fill-\[?Canvas\]?(\s|$)|fill-none/)
  })

  it("is cut out of a filled mark in the surface, the canvas under forced colours", () => {
    // GrayText on CanvasText or Highlight reads as the ground's outline alone: the canvas does not.
    expect(BOUND_CUT_FILL).toBe("var(--card)")
    expect([forced(BOUND_ON_MARK, "fill"), forced(BOUND_ON_MARK, "stroke")]).toEqual([
      "Canvas",
      "CanvasText",
    ])
    const unforced = (classes: string) => classes.split(" ").filter((c) => !c.includes("forced"))
    expect(unforced(BOUND_ON_MARK)).toEqual(unforced(BOUND_MARK))
    expect([forced(BAR_FILL.first, "fill"), forced(BAR_FILL.danger, "fill")]).toEqual([
      "CanvasText",
      "Highlight",
    ])
  })
})

describe("a meter row under forced colours", () => {
  it("fills in CanvasText and outlines its track, as a progress bar does (theme.css)", () => {
    const css = rules.replace(/\s+/g, " ")
    const forced = css.slice(css.indexOf("@media (forced-colors: active)"))
    expect(forced).toMatch(
      /\[data-slot="meter-fill"\] \):not\(\[data-theme-mode="light"\] \*\) \{ background-color: CanvasText; \}/,
    )
    expect(forced).toContain('[data-slot="meter-track"] { outline: 1px solid CanvasText; }')
  })
})
