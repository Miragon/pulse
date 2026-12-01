import { describe, expect, it } from "vitest"
import { textWidth } from "./chart-layout.js"
import {
  fitWords,
  LABEL_INSET,
  placeReferences,
  referencePath,
  type Box,
} from "./reference-layout.js"
import { across, broken, named, place, plotOf, words } from "./reference-layout.test-support.js"

/**
 * Where a reference line's words go, without a browser: inside the plot at every width, height and
 * labels' size, beside their own line or on it, never across another line the plot draws, clear of
 * the other references' words and of the grid where they can be, every reference with its words
 * wherever a place holds them all, whatever order the page lists them in, and one left out whole
 * where none does; cut short where the plot is narrow; the dash broken under its own words. The
 * search: `reference-search.test.ts`; the marks and the crosshair: `reference-marks.test.ts`; the
 * refusal: `reference-check.test.ts`.
 */

/** The widths the acceptance names: a phone, a tablet column, a wide page. */
const WIDTHS = [360, 720, 1240]
/** A chart's default plot height, and a short one. */
const HEIGHTS = [160, 80]

/** The labels' size at a 16, a 20 and a 24 px root: the small step, 0.8125 rem. */
const SIZES = [13, 16.25, 19.5]

describe("a reference's words", () => {
  it.each(WIDTHS)("at %i px sit inside the plot by their line, clear of each other's", (w) => {
    for (const values of [[500], [500, 520], [990, 10], [0, 1000], [100, 400, 600, 900]]) {
      for (const height of HEIGHTS) {
        const plot = plotOf(w, height, [0, 1000])
        const placed = place(named(values), plot)
        expect(broken(placed, plot), `${String(w)} px, ${values.join(" ")}`).toEqual([])
        expect(across(placed, plot.zero).flat()).toEqual([])
      }
    }
  })

  it.each(WIDTHS)("at %i px name a line at the axis' top and one 16 px under it", (w) => {
    // The values reach 820; the axis ends at the limit of 1,000, the target 16 px below it, at the
    // labels' size of a 16, a 20 and a 24 px root.
    for (const px of SIZES) {
      for (const values of [
        [900, 1000],
        [1000, 900],
        [800, 900, 1000],
        [1000, 1000],
        [0, 0],
      ]) {
        const plot = plotOf(w, 160, [820, ...values], { px })
        const placed = place(named(values), plot)
        const name = `${String(w)} px, ${String(px)} px labels, ${values.join(" ")}`
        expect(broken(placed, plot), name).toEqual([])
        expect(across(placed, plot.zero).flat(), name).toEqual([])
      }
      const plot = plotOf(w, 160, [820, 900, 1000], { px })
      // Beside their line where the other leaves room, on it at the axis' top where none does.
      const [target, limit] = place(named([900, 1000]), plot)
      expect(target?.label?.box.top).toBeGreaterThan(target?.y ?? 0)
      expect(limit?.label?.box.top).toBeLessThan(limit?.y ?? 0)
      expect(limit?.label?.box.bottom).toBeGreaterThan(limit?.y ?? 0)
    }
  })

  it.each(WIDTHS)("at %i px leave one out where two lines lie closer than words fit", (w) => {
    // 8 px apart at the axis' top (950 and 1,000; a short plot's 900 and 1,000), 2 px apart at
    // its foot: no place by either line keeps clear of the other, so one is left out whole.
    for (const px of SIZES) {
      for (const [height, values] of [
        [160, [950, 1000]],
        [80, [900, 1000]],
        [160, [5, 20]],
      ] as const) {
        const plot = plotOf(w, height, [820, ...values], { px })
        const placed = place(named(values), plot)
        const name = `${String(w)}x${String(height)}, ${String(px)} px labels, ${values.join(" ")}`
        expect(placed.filter(({ label }) => label).length, name).toBe(1)
        expect(
          broken(
            placed.filter(({ label }) => label),
            plot,
          ),
          name,
        ).toEqual([])
        expect(across(placed, plot.zero).flat(), name).toEqual([])
      }
    }
  })

  it.each(SIZES)(
    "with %s px labels name two long labels at a phone's width in either order",
    (px) => {
      // The bars reach 820: below its line the target's words would stand over them, so they stand
      // best on it, where they would leave the limit on the axis' top no place. Both are named
      // (one where the lines lie 8 px apart), and the same way whichever the page lists first.
      const pair = [
        { value: 900, label: "Service level target" },
        { value: 1000, label: "Contractual limit" },
      ]
      for (const height of HEIGHTS) {
        const base = plotOf(360, height, [820, 900, 1000], { px })
        const plot = { ...base, marks: (box: Box) => box.bottom > base.y(820) }
        const forth = place(pair, plot)
        const name = `${String(px)} px labels, ${String(height)} px high`
        expect(place([...pair].reverse(), plot).reverse(), name).toEqual(forth)
        expect(forth.filter(({ label }) => label).length, name).toBe(height === 160 ? 2 : 1)
        expect(
          broken(
            forth.filter(({ label }) => label),
            plot,
          ),
          name,
        ).toEqual([])
        expect(across(forth, plot.zero).flat(), name).toEqual([])
      }
    },
  )

  it("start at the plot's left above their line, else below it, then along it", () => {
    const plot = plotOf(720, 160, [0, 1000])
    const at = (values: number[]) =>
      place(named(values), plot).map(({ label, y }) => [
        label?.box.left,
        label && label.box.bottom < y,
      ])
    // 250 between the hairlines: above. The top tick's row: below it, inside the plot.
    expect(at([250])).toEqual([[plot.left, true]])
    expect(at([1000])).toEqual([[plot.left, false]])
    // Two lines a pixel apart: one's words above, the other's below, neither across a line.
    expect(at([250, 256]).map(([, above]) => above)).toEqual([false, true])
    // Five on one row: along it, above and below, each with its words.
    const crowded = place(
      [1, 2, 3, 4, 5].map((n) => ({ value: 250, label: `Plan ${String(n)}` })),
      plot,
    )
    expect(broken(crowded, plot)).toEqual([])
  })

  it("on a crowded narrow plot leave a reference out whole rather than draw it unnamed", () => {
    // Six on one row of a plot as narrow as one label: above the row and below it, no more.
    const plot = { ...plotOf(360, 160, [0, 1000]), left: 240 }
    const placed = place(
      [1, 2, 3, 4, 5, 6].map((n) => ({ value: 250, label: `Plan ${String(n)}` })),
      plot,
    )
    expect(placed.map(({ label }) => label?.text ?? null)).toEqual([
      "Plan 1: 250",
      "Plan 2: 250",
      null,
      null,
      null,
      null,
    ])
    expect(broken(placed.slice(0, 2), plot)).toEqual([])
  })

  it("keep clear of a grid hairline where a place allows, and cross one where none does", () => {
    const plot = plotOf(720, 160, [0, 1000])
    // 450 lies 13 px under the hairline of 500: above it the words would cross it.
    const [below] = place([{ value: 450, label: "Target" }], plot)
    expect(below?.label?.box.top).toBeGreaterThan(below?.y ?? 0)
    // A plot of hairlines 10 px apart leaves no row clear: the words still find a place.
    const dense = { ...plot, grid: Array.from({ length: 17 }, (_, i) => 10.5 + i * 10) }
    const [crossing] = place([{ value: 450, label: "Target" }], dense)
    expect(crossing?.label?.text).toBe("Target: 450")
  })

  it("stand beside the zero line, never on it, which keeps its row unbroken", () => {
    const plot = plotOf(720, 160, [-200, 400])
    const [zero] = place([{ value: 0, label: "Break-even" }], plot)
    expect(zero?.dash).toBe(false)
    expect(zero?.label?.text).toBe("Break-even: 0")
    expect((zero?.label?.box.bottom ?? 0) < (zero?.y ?? 0)).toBe(true)
  })

  it("cut the page's label short where the plot is narrow, the value always whole", () => {
    const label = "Agreed time to the first answer under our service level"
    const fit = (room: number, px = 13, value = "1h 0m") =>
      fitWords({ label, value }, room, px, words)
    expect(fit(1000)).toBe(`${label}: 1h 0m`)
    const cut = fit(240)
    expect(cut).toMatch(/^Agreed time to .+…: 1h 0m$/)
    expect(textWidth(cut ?? "")).toBeLessThanOrEqual(240)
    // A space never stands before the ellipsis; a letter of another script counts as one.
    const short = (text: string, value: string) =>
      fitWords({ label: text, value }, textWidth(`${text.slice(0, 2)}…: ${value}`), 13, words)
    expect(
      fitWords({ label: "Target value", value: "5" }, textWidth("Target…: 5"), 13, words),
    ).toBe("Target…: 5")
    expect(short("日本語のラベル", "5")).toBe("日本…: 5")
    // Not one letter beside the value: no words on the plot, none past its edge.
    expect(fit(textWidth("1h 0m"))).toBeNull()
    const plot = plotOf(720, 160, [0, 1000])
    expect(placeReferences([{ y: 90.5, dash: true, text: null, onText: null }], plot)).toEqual([
      { y: 90.5, dash: true, label: null },
    ])
  })

  it("take the size a reader's font setting gives the labels: wider and taller words", () => {
    const label = "Agreed time to the first answer under our service level"
    // At a 20 px root the labels are 16.25 px: fewer letters fit, never past the room.
    const large = fitWords({ label, value: "1h 0m" }, 240, 16.25, words) ?? ""
    expect(large.length).toBeLessThan(
      (fitWords({ label, value: "1h 0m" }, 240, 13, words) ?? "").length,
    )
    expect(textWidth(large, 16.25)).toBeLessThanOrEqual(240)
    const plot = { ...plotOf(720, 160, [0, 1000]), px: 16.25 }
    const [target] = place([{ value: 500, label: "Target" }], plot)
    const box = target?.label?.box ?? { left: 0, right: 0, top: 0, bottom: 0 }
    expect(box.bottom - box.top).toBe(22.5)
    expect(box.right - box.left).toBe(textWidth("Target: 500", 16.25))
  })
})

describe("a reference line's dash", () => {
  it("runs whole from the plot's left to its right where no words lie on its row", () => {
    const plot = plotOf(720, 160, [0, 1000])
    const placed = place([{ value: 250, label: "Target" }], plot)
    const left = plot.left - LABEL_INSET
    expect(
      referencePath(placed[0] ?? { y: 0, dash: true, label: null }, { left, right: 720 }),
    ).toBe(`M${String(left)} ${String(placed[0]?.y)} H720`)
  })

  it("breaks under its own words on it, never a stub shorter than a dash before them", () => {
    const plot = plotOf(720, 160, [820, 900, 1000])
    const placed = place(named([900, 1000]), plot)
    const limit = placed[1]?.label?.box ?? { left: 0, right: 0, top: 0, bottom: 0 }
    // The words at the plot's left, 4 px from the gutter: the dash starts 2 px after them.
    expect(limit.left).toBe(plot.left)
    const path = referencePath(placed[1] ?? { y: 0, dash: true, label: null }, {
      left: plot.left - LABEL_INSET,
      right: 720,
    })
    expect(path).toBe(`M${String(limit.right + 2)} ${String(placed[1]?.y)} H720`)
  })

  it("breaks under its own words only where they sit on it, never under another's", () => {
    const box = { left: 100, right: 150, top: 42, bottom: 60 }
    const label = { text: "Plan: 4", x: 100, anchor: "start" as const, baseline: 56, box }
    const ends = { left: 40, right: 720 }
    expect(referencePath({ y: 50.5, dash: true, label }, ends)).toBe("M40 50.5 H98 M152 50.5 H720")
    // Its words beside it: the dash runs whole. A stub shorter than a dash is left out.
    expect(referencePath({ y: 70.5, dash: true, label }, ends)).toBe("M40 70.5 H720")
    const early = { ...label, box: { ...box, left: 41, right: 60 } }
    expect(referencePath({ y: 50.5, dash: true, label: early }, ends)).toBe("M62 50.5 H720")
    // The layout never lays words across another reference's line, so no dash breaks for them:
    // what a dash leaves out lies under its own words on it, a stub's 4 px beside them at most.
    const plot = plotOf(360, 160, [820, 900, 1000], { px: 19.5 })
    for (const reference of place(named([900, 1000]), plot)) {
      const path = referencePath(reference, { left: plot.left - LABEL_INSET, right: 360 })
      const drawn = [...path.matchAll(/M([\d.]+) [\d.]+ H([\d.]+)/g)].map(([, a, b]) => [
        Number(a),
        Number(b),
      ])
      const own = reference.label?.box
      const onIt = own && own.top < reference.y && reference.y < own.bottom ? own : null
      const gaps = Array.from({ length: 360 - plot.left }, (_, i) => plot.left + i).filter(
        (x) => !drawn.some(([a = 0, b = 0]) => a <= x && x <= b),
      )
      expect(gaps.every((x) => onIt && onIt.left - 6 <= x && x <= onIt.right + 6)).toBe(true)
    }
  })
})
