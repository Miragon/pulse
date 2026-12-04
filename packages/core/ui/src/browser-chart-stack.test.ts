/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { openStackPage } from "./browser-chart-stack.test-support.js"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * Stacked bars as Chromium paints them over the browser bundle (pulse-ui.js and its stylesheet),
 * on a card's surface, in each mode a chart keeps its look in: light, dark, high contrast
 * (`data-cd-kontrast`) and forced colours. In every one each stack stands on the zero line, its
 * first part in the ramp's first step (CanvasText under forced colours), its second on it in the
 * second step (hollow under forced colours: the canvas inside a CanvasText edge), two rows of the
 * surface between them and no more, read from the pixels a column through each stack paints, at
 * 480 px, at a month's narrow bars in 360 px and where 150 stacks touch in 360 px, each on whole
 * pixels; the hollow shows in the pixels of a stack 3 px wide, never of one 2 px wide, whose edge
 * fills it; an incident bar stands beside the stack from the zero line in the danger tone
 * (Highlight), never on it; a stack with an unknown part draws none. Every bar of a chart is one
 * width at every point. Each stack is the bar of its whole, so equal wholes share one top, on a
 * reference line's row at the axis' top, and a year of days in 360 px draws every point, its
 * neighbours covering each other. The tooltip and the table name
 * each part and the whole, and a reference's words stay clear of the stacks. The page:
 * `browser-chart-stack.test-support.ts`. Set PULSE_UI_BROWSER_SHOTS to a folder to keep a
 * screenshot of every mode there.
 */

const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
/** The no-break space the kit writes after `≥`. */
const NBSP = " "

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/**
 * The colour each probe paints its text in, by its id: as Chromium computes it (`css`, to hold a
 * mark's computed fill to) and as the pixel `r,g,b` a canvas paints it in (`pixel`).
 */
const probesOf = (page: Page) =>
  page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    const spans = [...document.querySelectorAll("main > span")]
    const pixelOf = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = colour
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
    }
    const css = Object.fromEntries(spans.map((span) => [span.id, getComputedStyle(span).color]))
    const pixel = Object.fromEntries(spans.map((span) => [span.id, pixelOf(css[span.id] ?? "")]))
    return { css, pixel }
  })

/**
 * What a chart draws, in the page's px: each point's marks (its stack's parts and the bars beside
 * it, by their series' slot) with their boxes and the paint Chromium computes, the zero line's
 * row, the reference lines' rows and their words, and the rows of the hidden table.
 */
const chartOf = (page: Page, id: string) =>
  page.evaluate((chartId) => {
    const chart = document.getElementById(chartId)
    const svg = chart?.querySelector('[role="group"] > svg')
    if (!chart || !svg) throw new Error(`no chart ${chartId}`)
    const axis = [...svg.querySelectorAll('[data-slot="chart-value-axis"] > g')]
    const zero = axis
      .find((g) => g.querySelector("text")?.textContent === "0")
      ?.querySelector("line")
    if (!zero) throw new Error(`${chartId} has no zero line`)
    const groups = [...svg.querySelectorAll("g")].filter((g) =>
      [...g.children].some((c) => c.getAttribute("data-slot") === "chart-mark"),
    )
    const boxOf = (node: Element) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    return {
      zero: zero.getBoundingClientRect().top,
      groups: groups.map((g) =>
        [...g.children].map((mark) => {
          const { fill, stroke } = getComputedStyle(mark)
          return { slot: mark.getAttribute("data-series"), fill, stroke, ...boxOf(mark) }
        }),
      ),
      lines: [...svg.querySelectorAll('[data-slot="chart-reference"]')].map(
        (line) => line.getBoundingClientRect().top,
      ),
      words: [...svg.querySelectorAll('[data-slot="chart-reference-label"]')].map((text) => ({
        text: text.textContent,
        fill: getComputedStyle(text).fill,
        ...boxOf(text),
      })),
      table: [...chart.querySelectorAll("table tr")].map((row) =>
        [...row.children].map((cell) => cell.textContent),
      ),
    }
  }, id)

type Drawn = Awaited<ReturnType<typeof chartOf>>

/**
 * The pixels Chromium paints at each of `points` (page px, each inside the viewport), as `r,g,b`,
 * read from one screenshot of the viewport: the pixel whose box holds the point.
 */
async function pixelsAt(page: Page, points: readonly { x: number; y: number }[]) {
  const png = (await page.screenshot()).toString("base64")
  return page.evaluate(
    async ({ data, at }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = document.createElement("canvas")
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      if (ctx === null) throw new Error("no canvas")
      ctx.drawImage(image, 0, 0)
      return at.map(({ x, y }) =>
        [...ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data].slice(0, 3).join(","),
      )
    },
    { data: png, at: points },
  )
}

type Paint = { fill: string | undefined; stroke: string | undefined }

/** What each slot paints in a mode, its fill and its edge, by the probes' computed colours. */
function paintsOf(css: Readonly<Record<string, string>>, forced: boolean): Record<string, Paint> {
  if (forced) {
    return {
      first: { fill: css.canvastext, stroke: "none" },
      second: { fill: css.canvas, stroke: css.canvastext },
      danger: { fill: css.highlight, stroke: "none" },
    }
  }
  return {
    first: { fill: css["chart-1"], stroke: "none" },
    second: { fill: css["chart-2"], stroke: "none" },
    danger: { fill: css.danger, stroke: "none" },
  }
}

/** The week's marks by point: the unknown part's day draws its incident bar alone. */
const WEEK_SLOTS = [
  ["first", "second", "danger"],
  ["first", "second"],
  ["first", "second", "danger"],
  ["danger"],
  ["first", "second"],
  ["first", "second", "danger"],
]

/**
 * Each mark of a chart in its slot's paint; each stack on the zero line, its second part over its
 * first, as wide, its outline 2.5 px above it (half a pixel inside its box, for the edge forced
 * colours draw); an incident bar to the right of the stack.
 */
function expectMarks(chart: Drawn, paints: Record<string, Paint>, mode: string) {
  for (const [i, group] of chart.groups.entries()) {
    const at = `${mode} ${String(i)}`
    for (const mark of group) {
      expect({ fill: mark.fill, stroke: mark.stroke }, at).toEqual(paints[mark.slot ?? ""])
    }
    const [first, second] = group
    // The zero line's hairline lies on the row under the stack's foot.
    if (first?.slot === "first") expect(chart.zero - first.bottom, at).toBeCloseTo(0.5)
    if (first?.slot === "first" && second?.slot === "second") {
      expect(second.left - first.left, at).toBeCloseTo(0)
      expect(second.right - first.right, at).toBeCloseTo(0)
      expect(first.top - second.bottom, at).toBeCloseTo(2.5)
    }
    const incident = group.find((mark) => mark.slot === "danger")
    const stack = group.find((mark) => mark.slot !== "danger")
    if (incident && stack) expect(incident.left, at).toBeGreaterThan(stack.right)
  }
}

/**
 * Where a column through each two-part stack reads, in its first part's middle: the row the
 * second part's edge starts on, the two rows of the gap, the first part's top two rows.
 */
const gapProbes = (chart: Drawn) =>
  chart.groups.flatMap(([first, second]) => {
    if (first?.slot !== "first" || second?.slot !== "second") return []
    const x = (first.left + first.right) / 2
    return [[-2.5, -1.5, -0.5, 0.5, 1.5].map((dy) => ({ x, y: first.top + dy }))]
  })

/** The middle of each two-part stack's second part, where its hollow shows under forced colours. */
const hollowProbes = (chart: Drawn) =>
  chart.groups.flatMap(([first, second]) => {
    if (first?.slot !== "first" || second?.slot !== "second") return []
    return [{ x: (second.left + second.right) / 2, y: (second.top + second.bottom) / 2 }]
  })

/** The widths of a chart's stacks and of its incident bars, each to a hundredth of a pixel. */
function widthsOf(chart: Drawn) {
  const widths = (incident: boolean) => [
    ...new Set(
      chart.groups
        .flat()
        .filter((mark) => (mark.slot === "danger") === incident)
        .map((mark) => Math.round((mark.right - mark.left) * 100) / 100),
    ),
  ]
  return { stacks: widths(false), incidents: widths(true) }
}

describe("a stacked bar chart, painted in every mode", () => {
  it.each(MODES)(
    "%s: its parts in their slots, 2 px of the surface between them, incidents beside",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openStackPage({ browser, bundle }, how.root, forced)
      try {
        const { css, pixel } = await probesOf(page)
        const paints = paintsOf(css, forced)
        const week = await chartOf(page, "week")
        const month = await chartOf(page, "month")
        const touching = await chartOf(page, "touching")
        expect(week.groups.map((g) => g.map((mark) => mark.slot))).toEqual(WEEK_SLOTS)
        expect(month.groups).toHaveLength(30)
        expect(touching.groups).toHaveLength(150)
        expectMarks(week, paints, `${mode} week`)
        expectMarks(month, paints, `${mode} month`)
        expectMarks(touching, paints, `${mode} touching`)
        // Stacks that touch lie on whole pixels: each owns its columns, none bleeds into the next.
        touching.groups.forEach(([stack = { left: 0.5, right: 0 }], i) => {
          const at = `${mode} touching ${String(i)}`
          expect(Number.isInteger(stack.left), at).toBe(true)
          expect(stack.left, at).toBeGreaterThanOrEqual(touching.groups[i - 1]?.[0]?.right ?? 0)
        })
        const probes = [...gapProbes(week), ...gapProbes(month), ...gapProbes(touching)]
        expect(probes).toHaveLength(5 + 30 + 150)
        const read = await pixelsAt(page, probes.flat())
        const surface = forced ? pixel.canvas : pixel.card
        const firstPart = forced ? pixel.canvastext : pixel["chart-1"]
        probes.forEach((_, i) => {
          const [edge, ...below] = read.slice(i * 5, i * 5 + 5)
          // Two rows of the surface between the parts, the first part's colour under them.
          expect(below, `${mode} stack ${String(i)}`).toEqual([
            surface,
            surface,
            firstPart,
            firstPart,
          ])
          // Over the gap the second part begins: its CanvasText edge under forced colours.
          if (forced) expect(edge, `${mode} stack ${String(i)}`).toBe(pixel.canvastext)
          else expect(edge, `${mode} stack ${String(i)}`).not.toBe(surface)
        })
        // The second part's middle: its fill, under forced colours the canvas of a stack 3 px wide
        // (the month's) and never of one 2 px wide (the touching stacks'), whose edge fills it.
        const month3 = hollowProbes(month)
        const touching2 = hollowProbes(touching)
        expect(widthsOf(month).stacks).toEqual([3])
        expect(widthsOf(touching).stacks).toEqual([2])
        const middles = await pixelsAt(page, [...month3, ...touching2])
        const hollow = middles.slice(0, month3.length)
        const narrow = middles.slice(month3.length)
        if (forced) {
          expect(hollow, `${mode} month`).toEqual(month3.map(() => pixel.canvas))
          expect(
            narrow.filter((p) => p === pixel.canvas),
            `${mode} touching`,
          ).toEqual([])
        } else {
          expect([...hollow, ...narrow], mode).toEqual(middles.map(() => pixel["chart-2"]))
        }
        if (SHOTS) {
          await fitViewportToPage(page)
          const shot = `chart-stack-${mode.replace(/\s+/g, "-")}.png`
          await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
        }
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it.each(MODES)(
    "%s: one width a chart, equal wholes share one top at a target, a year draws every point",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openStackPage({ browser, bundle }, how.root, forced)
      try {
        const paints = paintsOf((await probesOf(page)).css, forced)
        // Every stack of a chart is one width at every point, each incident bar as wide.
        for (const id of ["week", "month", "touching", "equal", "year", "ninety"]) {
          const { stacks, incidents } = widthsOf(await chartOf(page, id))
          expect(stacks, `${mode} ${id}`).toHaveLength(1)
          if (incidents.length > 0) expect(incidents, `${mode} ${id}`).toEqual(stacks)
        }
        const equal = await chartOf(page, "equal")
        expect(equal.groups.map((g) => g.map((mark) => mark.slot))).toEqual([
          ["first"],
          ["first", "second", "danger"],
          ["first", "second"],
          ["first", "second", "danger"],
        ])
        expectMarks(equal, paints, `${mode} equal`)
        // 1,000 + 0, 999 + 1, 995 + 5 and 990 + 10 reach one top, on the target's row: the line
        // lies on a whole pixel row and the top at the value, which at the axis' top is a whole
        // pixel; at another value the top lies within half a pixel of the line's row.
        const [line = 0] = equal.lines
        const tops = equal.groups.map((g) =>
          Math.min(...g.filter((mark) => mark.slot !== "danger").map((mark) => mark.top)),
        )
        for (const top of tops) {
          expect(top, `${mode} equal`).toBeCloseTo(tops[0] ?? 0)
          expect(top, `${mode} equal`).toBeGreaterThanOrEqual(line - 0.5)
        }
        // Below a pixel a bar the chart still draws every point, each stack on the zero line, and
        // the bars of neighbouring points cover each other, as the docs say.
        const year = await chartOf(page, "year")
        expect(year.groups).toHaveLength(365)
        for (const [first] of year.groups) {
          expect(year.zero - (first?.bottom ?? 0), `${mode} year`).toBeCloseTo(0.5)
        }
        const covered = year.groups.filter(
          (g, i) =>
            Math.min(...g.map((mark) => mark.left)) <
            Math.max(...(year.groups[i - 1] ?? []).map((mark) => mark.right)),
        )
        expect(covered.length, `${mode} year`).toBeGreaterThan(0)
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it.each(MODES)(
    "%s: names each part and the whole, and a reference's words stay clear of the stacks",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openStackPage({ browser, bundle }, how.root, forced)
      try {
        const { css } = await probesOf(page)
        const week = await chartOf(page, "week")
        expect(week.words.map((w) => w.text)).toEqual(["Target: 100"])
        const [words = { left: 0, right: 0, top: 0, bottom: 0, fill: "" }] = week.words
        expect(words.fill).toBe(forced ? css.canvastext : css.muted)
        for (const mark of week.groups.flat()) {
          const apart =
            words.right <= mark.left ||
            mark.right <= words.left ||
            words.bottom <= mark.top ||
            mark.bottom <= words.top
          expect(apart, `${mode}: the words across a bar`).toBe(true)
        }
        expect(week.table).toEqual([
          ["Day", "Completed", "Cancelled", "Ended", "Open incidents"],
          ["Nov 20", "60", "50", "110", "2"],
          ["Nov 21", "80", "30", "110", "0"],
          ["Nov 22", "at least 40", "45", "at least 85", "1"],
          ["Nov 23", "70", "count unknown", "count unknown", "3"],
          ["Nov 24", "55", "65", "120", "0"],
          ["Nov 25", "90", "20", "110", "4"],
          ["Target: 100"],
        ])
        await page.getByRole("group", { name: "week" }).focus()
        for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowLeft")
        const tip = page.locator('#week [data-slot="chart-tooltip"] li')
        expect(await tip.evaluateAll((items) => items.map((li) => li.textContent))).toEqual([
          `≥${NBSP}40Completed`,
          "45Cancelled",
          `≥${NBSP}85Ended`,
          "1Open incidents",
        ])
        // The page asks for nothing the bundle lacks and throws nothing; a file it lacks and an
        // error it throws land in `problems`, so that check can fail.
        expect(problems).toEqual([])
        await page.evaluate(() => fetch("missing.js").then(String, String))
        await page.evaluate(() => {
          setTimeout(() => {
            throw new Error("thrown")
          })
        })
        await expect.poll(() => problems).toEqual(["requested missing.js", "thrown"])
      } finally {
        await close()
      }
    },
  )
})
