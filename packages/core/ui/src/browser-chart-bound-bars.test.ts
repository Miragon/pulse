/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { BOUND_BARS, openBoundBarsPage } from "./browser-chart-bound-bars.test-support.js"

/**
 * The width a bar takes a lower bound's arrow from, as Chromium paints it over the browser bundle
 * (pulse-ui.js and its stylesheet), on a card's surface, in light, dark, high contrast
 * (`data-cd-kontrast`) and forced colours. The arrow with its ground is 10 px wide, its stem's
 * middle on a whole pixel, so a bar takes it from 11 px: bars of 10 px, one pixel under, draw none
 * (one series above zero and below, two series grouped, a stack and its incident bar), and the
 * table still says "at least"; bars of 11 px draw each, over a bar's end or a stack's whole, under
 * the end of a bar below zero. No arrow lies outside its bar's columns: its outline with its ground
 * lies inside the bar's edges, and every pixel of the three columns on either side of the bar, on
 * the arrow's rows, paints as it does with the arrows hidden, in the mode's paint and with each
 * arrow and its ground in one colour of its own, while its stem's pixel does not: it paints in
 * the arrow's fill as the page computes it, the system's GrayText under forced colours. The page:
 * `browser-chart-bound-bars.test-support.ts`. Set PULSE_UI_BROWSER_SHOTS to a folder to keep a
 * screenshot of every mode there.
 */

const TIMEOUT = { timeout: 90_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
/** Each chart's arrows: none on bars of 10 px, every lower bound's on bars of 11 px. */
const ARROWS = {
  ...{ "one-10": 0, "two-10": 0, "stack-10": 0 },
  ...{ "one-11": 6, "two-11": 6, "stack-11": 6 },
}
/** How many cells of each chart's table say "at least": its lower bounds, a stack's wholes too. */
const AT_LEAST = { one: 6, two: 6, stack: 9 }
/** The columns read on either side of a bar. */
const BESIDE = 3

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/**
 * Each chart of the page, in page px: its bars' boxes (a stack's parts and the bars beside it), and
 * its arrows: the stem's middle and foot (from the outline, whose first point is the stem's left
 * foot) and the box of its outline.
 */
const chartsOf = (page: Page) =>
  page.evaluate(() => {
    const boxOf = (node: Element) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    return [...document.querySelectorAll("main > div")].map((card) => {
      const svg = card.querySelector('[role="group"] svg')
      if (!svg) throw new Error("a chart without a drawing")
      const origin = svg.getBoundingClientRect()
      const arrows = [...card.querySelectorAll('[data-slot="chart-bound"]')].map((path) => {
        const [x0 = 0, foot = 0] = (path.getAttribute("d") ?? "")
          .slice(1)
          .split(/[\s,VHLZ]+/)
          .map(Number)
        const { fill } = getComputedStyle(path)
        return { x: origin.left + x0 + 1, foot: origin.top + foot, fill, ...boxOf(path) }
      })
      const bars = [...card.querySelectorAll('[data-slot="chart-mark"]')].map(boxOf)
      const cells = [...card.querySelectorAll("table td")].map((td) => td.textContent)
      return { id: card.id, bars, arrows, cells }
    })
  })

type Chart = Awaited<ReturnType<typeof chartsOf>>[number]
type Arrow = Chart["arrows"][number]
type Bar = Chart["bars"][number]

/**
 * The pixels Chromium paints at each of `points` (page px), as `r,g,b`, from one screenshot of the
 * viewport, which holds the page (`browser-viewport.test-support.ts` says why it is no full page).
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

/** A computed colour as a canvas paints it, `r,g,b`. */
const pixelOf = (page: Page, colour: string) =>
  page.evaluate((c) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
  }, colour)

/** The bar an arrow marks: the one its stem's middle lies over, a stack's parts as one. */
function barOf(chart: Chart, arrow: Arrow): Bar {
  const under = chart.bars.filter((bar) => Math.abs((bar.left + bar.right) / 2 - arrow.x) <= 1)
  const [first] = under
  if (first === undefined) throw new Error(`${chart.id}: an arrow at ${String(arrow.x)} on no bar`)
  return {
    left: first.left,
    right: first.right,
    top: Math.min(...under.map((bar) => bar.top)),
    bottom: Math.max(...under.map((bar) => bar.bottom)),
  }
}

/**
 * The points to read around one arrow: its stem, then every pixel of the three columns on either
 * side of its bar's columns on the arrow's rows with its ground, a row more either way.
 */
function readsAround(arrow: Arrow, bar: Bar) {
  const columns = Array.from({ length: BESIDE }, (_, i) => [
    Math.floor(bar.left) - 1 - i,
    Math.ceil(bar.right) + i,
  ]).flat()
  const rows = Array.from(
    { length: Math.ceil(arrow.bottom) - Math.floor(arrow.top) + 4 },
    (_, i) => Math.floor(arrow.top) - 2 + i,
  )
  const beside = rows.flatMap((y) => columns.map((x) => ({ x: x + 0.5, y: y + 0.5 })))
  return [{ x: arrow.x - 0.5, y: arrow.foot - 1.5 }, ...beside]
}

/**
 * Each chart's bars as wide as its card lays them out, its arrows by that width, each arrow's
 * outline and its ground inside its bar's edges, and the table's words.
 */
function expectCharts(charts: readonly Chart[], at: string) {
  expect(
    charts.map((chart) => chart.id),
    at,
  ).toEqual(BOUND_BARS.map((chart) => chart.id))
  const counts = Object.fromEntries(charts.map((chart) => [chart.id, chart.arrows.length]))
  expect(counts, at).toEqual(ARROWS)
  for (const chart of charts) {
    const wide = BOUND_BARS.find((c) => c.id === chart.id)?.bars ?? 0
    for (const bar of chart.bars) {
      expect(bar.right - bar.left, `${at} ${chart.id} bar`).toBeCloseTo(wide, 2)
    }
    for (const arrow of chart.arrows) {
      const bar = barOf(chart, arrow)
      const where = `${at} ${chart.id} at ${String(arrow.x)}`
      expect(arrow.left - 1, where).toBeGreaterThanOrEqual(bar.left - 0.01)
      expect(arrow.right + 1, where).toBeLessThanOrEqual(bar.right + 0.01)
    }
    const words = AT_LEAST[chart.id.split("-")[0] as keyof typeof AT_LEAST]
    expect(chart.cells.filter((cell) => cell?.startsWith("at least")).length, at).toBe(words)
  }
}

/** The arrows painted whole in one colour no mode paints, their ground too, or hidden. */
const FOOTPRINT = `[data-slot="chart-bound"] {
  fill: rgb(255, 0, 255) !important; stroke: rgb(255, 0, 255) !important;
  forced-color-adjust: none !important;
}`
const HIDDEN = '[data-slot="chart-bound"] { visibility: hidden !important }'

/**
 * No arrow pixel outside its bar's columns: beside each bar, on its arrow's rows, the page paints
 * as it does with the arrows hidden, both as the mode paints them and with each arrow and its
 * ground in one colour of its own (its footprint, whose ground the surface around a bar hides),
 * while each arrow's stem paints otherwise there, in the arrow's computed fill.
 */
async function expectNoOverhang(page: Page, charts: readonly Chart[], at: string) {
  const arrows = charts.flatMap((chart) =>
    chart.arrows.map((arrow) => ({
      id: chart.id,
      arrow,
      reads: readsAround(arrow, barOf(chart, arrow)),
    })),
  )
  const points = arrows.flatMap(({ reads }) => reads)
  const shown = await pixelsAt(page, points)
  await page.addStyleTag({ content: FOOTPRINT })
  const marked = await pixelsAt(page, points)
  await page.addStyleTag({ content: HIDDEN })
  const bare = await pixelsAt(page, points)
  const inks = await Promise.all(arrows.map(({ arrow }) => pixelOf(page, arrow.fill)))
  let i = 0
  for (const [a, { id, arrow, reads }] of arrows.entries()) {
    const where = `${at} ${id} at ${String(arrow.x)}`
    const stem = [shown[i], shown[i] === bare[i], marked[i]]
    expect(stem, `${where} its stem`).toEqual([inks[a], false, "255,0,255"])
    const beside = reads.slice(1).map((point, k) => ({ point, k: i + 1 + k }))
    const moved = beside.filter(({ k }) => shown[k] !== bare[k] || marked[k] !== bare[k])
    expect(
      moved.map(({ point }) => point),
      `${where} beside its bar`,
    ).toEqual([])
    i += reads.length
  }
}

describe("a bar's width for a lower bound's arrow, painted in every mode", () => {
  it.each(MODES)(
    "%s: none on bars of 10 px, on bars of 11 px each inside its bar's columns",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const opened = await openBoundBarsPage({ browser, bundle }, { root: how.root, forced })
      const { page, problems } = opened
      try {
        const charts = await chartsOf(page)
        expectCharts(charts, mode)
        if (SHOTS) {
          const shot = `chart-bound-bars-${mode.replace(/\s+/g, "-")}.png`
          await page.screenshot({ path: join(SHOTS, shot) })
        }
        await expectNoOverhang(page, charts, mode)
        expect(problems, mode).toEqual([])
      } finally {
        await opened.close()
      }
    },
  )
})
