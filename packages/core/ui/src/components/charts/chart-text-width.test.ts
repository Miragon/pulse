import { describe, expect, it } from "vitest"
import { gutterWidth, labelPxOf, textWidth } from "./chart-layout.js"

/**
 * The width a chart lays out for a label against the widths fonts set it in: Chromium at the
 * labels' 13 px with tabular figures (`getBBox`), the widest of DejaVu Sans (the system font a
 * page without Geist sets its labels in on Linux), Liberation Sans, Lato and Geist, none of which
 * is the widest for every label. A label the layout lays out narrower than it sets runs past the
 * value axis' gutter, or into its neighbour on the point axis; `browser-chart-units.test.ts`
 * paints them.
 */

/** Each label the kit's formatters write on an axis, or a page's on its points, and its px. */
const MEASURED: Readonly<Record<string, number>> = {
  "100%": 37.17,
  "50%": 28.91,
  "5%": 20.63,
  "0.05%": 41.31,
  "500ms": 44.48,
  "1h 0m": 41.58,
  "10m 0s": 48.61,
  "-1m 30s": 53.3,
  "−420ms": 55.37,
  "10 Min. 0 s": 71.41,
  "1000": 33.09,
  "1,234": 37.22,
  "10k": 24.54,
  "1.5M": 31.89,
  "-€2,000": 50.19,
  "€6,000": 45.5,
  "1.000 €": 49.63,
  "100 kB": 45.41,
  "12.3 kilometers per hour": 161.95,
  "Nov 20": 46.05,
  "Mi., 20.": 47.91,
  "Wed 25": 49.03,
  WWW: 40.92,
  mmm: 38,
  // Spaces no formatter writes: an ideographic one in a page's date, an em space between two.
  "11月\u300020日": 72.09,
  "Q1\u2003Q2": 50.02,
}

describe("a label's width", () => {
  it.each(Object.entries(MEASURED))(
    "lays out %s no narrower than any font sets it",
    (label, px) => {
      expect(textWidth(label)).toBeGreaterThanOrEqual(px)
    },
  )

  it.each(Object.entries(MEASURED))("lays out %s at most 30 % wider than it sets", (label, px) => {
    expect(textWidth(label)).toBeLessThanOrEqual(px * 1.3)
  })

  it("counts each character by its kind: digits tight, a percent sign and an m wide", () => {
    expect(textWidth("")).toBe(0)
    expect(textWidth("888")).toBeLessThan(textWidth("88%"))
    expect(textWidth("iiii")).toBeLessThan(textWidth("8888"))
    expect(textWidth("DDDD")).toBeLessThan(textWidth("mmmm"))
    // A letter of another script counts as the widest.
    expect(textWidth("日")).toBe(textWidth("W"))
  })

  it("counts the spaces the formatters write as narrow, any other space as the widest", () => {
    // A space, a no-break space (German `5.000 €`) and a narrow one (French `5 000 €`).
    for (const space of [" ", "\u00a0", "\u202f"]) expect(textWidth(space)).toBe(textWidth("."))
    // An ideographic space and an em space set at a whole em.
    for (const space of ["\u3000", "\u2003"]) expect(textWidth(space)).toBe(textWidth("W"))
  })

  it("grows with the size a reader's font setting gives the labels, 13 px at a 16 px root", () => {
    expect(labelPxOf(16)).toBe(13)
    expect(labelPxOf(20)).toBe(16.25)
    // A root that is not a size leaves the labels at 13 px.
    for (const root of [Number.NaN, 0, -16]) expect(labelPxOf(root)).toBe(13)
    // Each character's em at that size: 6.48 em of `Target: 500`, 84.24 px at 13, 105.3 at 16.25.
    expect(textWidth("Target: 500")).toBe(85)
    expect(textWidth("Target: 500", 16.25)).toBe(106)
  })

  it("keeps the value axis' gutter to its widest label and the gap", () => {
    expect(gutterWidth(["€0", "-€2,000", "€6,000"])).toBe(textWidth("-€2,000") + 8)
    expect(gutterWidth([])).toBe(8)
  })
})
