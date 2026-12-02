/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { openBoundsPage } from "./browser-chart-bounds.test-support.js"
import { contrastRatio } from "./testing/contrast.js"

/**
 * A lower bound on the plot as Chromium paints it over the browser bundle (pulse-ui.js and its
 * stylesheet), on a card's surface, at 360 and 1240 px, in each mode a chart keeps its look in:
 * light, dark, high contrast (`data-cd-kontrast`) and forced colours. In every one each lower
 * bound's arrow fills in the foreground (GrayText under forced colours), a colour no slot paints
 * (the ramp's two steps and the danger tone; CanvasText, the canvas and Highlight), read from the
 * pixels of its stem and its head: solid, 3:1 at least against what lies past its ground (but the
 * stem in a band 3 cell under forced colours, whose mark ends under the head); it lies on 1 px of
 * the surface (the canvas), which the pixel beside its stem reads. On a filled mark (inside a bar
 * below zero, in a heat cell of a strong band) it is cut out of the mark in the surface (the
 * canvas, its ground CanvasText, under forced colours), and the mark shows past its ground on
 * every side, at its head's corners too. It stands 2 px over a bar's end, over the zero line for a
 * bound of 0, inside a bar below zero or under a short one's end, above the point labels, over a
 * stack's whole and an incident bar, inside a sparkline's clipping box and in the middle of a heat
 * grid's and a calendar's cell, a pixel of its band past its ground; a bar narrower than the arrow
 * with its ground (grouped bars and a month of days on a phone) and meter rows draw none, and the
 * width's edge is `browser-chart-bound-bars.test.ts`'s. The table still says "at least". The page:
 * `browser-chart-bounds.test-support.ts`. Set PULSE_UI_BROWSER_SHOTS to a folder to keep a
 * screenshot of every mode at each width there.
 */

const TIMEOUT = { timeout: 90_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
const WIDTHS = [360, 1240]

/**
 * How many arrows each chart draws at a width: its lower bounds, each where its chart has the
 * room, none on a phone on grouped bars 9 px wide or a month's bars 7.5 px wide, narrower than the
 * arrow with its ground, nor in a narrow year's cells, too narrow to show their band beside one.
 */
const ARROWS = (width: number) => ({
  ...{ stacked: 2, net: 3, lines: 4, spark: 1, grid: 4, red: 4, cells: 6 },
  ...(width > 360 ? { bars: 4, dense: 4, calendar: 3 } : { bars: 0, dense: 0, calendar: 0 }),
})
/**
 * How many lie on a filled mark: inside the net's bar and the month's bars where they hold one,
 * too narrow on a phone, in the cells of bands 1 and 2.
 */
const ON_MARK = (width: number) => ({
  ...{ net: 1, grid: 2, red: 2, cells: 4 },
  ...(width > 360 ? { dense: 4, calendar: 3 } : {}),
})

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/**
 * Every arrow of the page, in page px: its chart, its stem's middle and foot, its neck and its
 * head's half width (read from its outline, whose first point is the stem's left foot), its box,
 * whether it is in view, under a dot and on a mark, its cell, and the paint Chromium computes for
 * it; each chart's marks with their boxes, and its zero line's row.
 */
const boundsOf = (page: Page) =>
  page.evaluate(() => {
    const boxOf = (node: Element) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    const arrows = [...document.querySelectorAll('[data-slot="chart-bound"]')].map((path) => {
      const svg = path.closest("svg")
      if (!svg) throw new Error("an arrow outside a drawing")
      const origin = svg.getBoundingClientRect()
      // The outline's numbers: the stem's left foot, the neck under the head, the head's left
      // corner, the tip.
      const [x0 = 0, foot = 0, neck = 0, corner = 0] = (path.getAttribute("d") ?? "")
        .slice(1)
        .split(/[\s,VHLZ]+/)
        .map(Number)
      const { fill, stroke, paintOrder } = getComputedStyle(path)
      const cell = path.closest('[data-slot="heat-cell"]')
      // A calendar's weeks scroll in their region: an arrow outside its box is out of view.
      const region = (path.closest('[role="group"]') ?? svg).getBoundingClientRect()
      const box = boxOf(path)
      // A line's dot (a value alone, the latest of a sparkline) drawn over the arrow's foot.
      const dotted = [...svg.querySelectorAll("circle")].some((dot) => {
        const [cx, cy] = [Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy"))]
        return Math.abs(cx - x0 - 1) <= 1 && cy - foot >= 0 && cy - foot <= 6
      })
      return {
        chart: path.closest("main > div")?.id ?? "",
        x: origin.left + x0 + 1,
        foot: origin.top + foot,
        neck: origin.top + neck,
        half: x0 + 1 - corner,
        onMark: (path.getAttribute("class") ?? "").includes("forced-colors:fill-[Canvas]"),
        box,
        svg: boxOf(svg),
        visible: box.left >= region.left && box.right <= region.right,
        dotted,
        fill,
        stroke,
        paintOrder,
        cell: cell ? { band: cell.getAttribute("data-band"), ...boxOf(cell) } : null,
      }
    })
    const marks = [...document.querySelectorAll('main > div [data-slot="chart-mark"]')].map(
      (mark) => ({
        chart: mark.closest("main > div")?.id ?? "",
        slot: mark.getAttribute("data-series"),
        tag: mark.tagName,
        ...boxOf(mark),
      }),
    )
    const zeros = [...document.querySelectorAll('[data-slot="chart-value-axis"] > g')]
      .filter((g) => g.querySelector("text")?.textContent === "0")
      .map((g) => ({
        chart: g.closest("main > div")?.id ?? "",
        top: g.querySelector("line")?.getBoundingClientRect().top ?? 0,
      }))
    return { arrows, marks, zeros }
  })

/** The colour each probe paints its text in: as Chromium computes it, and as a canvas paints it. */
const probesOf = (page: Page) =>
  page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    const pixelOf = (colour: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = colour
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
    }
    const spans = [...document.querySelectorAll("main > span")]
    const css = Object.fromEntries(spans.map((span) => [span.id, getComputedStyle(span).color]))
    const pixel = Object.fromEntries(spans.map((span) => [span.id, pixelOf(css[span.id] ?? "")]))
    return { css, pixel }
  })

/**
 * The pixels Chromium paints at each of `points` (page px), as `r,g,b`, read from one screenshot
 * of the whole page: the pixel whose box holds the point.
 */
async function pixelsAt(page: Page, points: readonly { x: number; y: number }[]) {
  const png = (await page.screenshot({ fullPage: true })).toString("base64")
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

type Drawn = Awaited<ReturnType<typeof boundsOf>>
type Probes = Awaited<ReturnType<typeof probesOf>>

/**
 * What an arrow paints in a mode, on a filled mark or not: its fill, its ground, and the colours it
 * must differ from (every slot's; on a mark under forced colours, the filled slots', since it is
 * cut out of one in the canvas); and what the net's bar paints.
 */
function paintsOf({ css, pixel }: Probes, forced: boolean) {
  const of = (ids: readonly string[], from: Readonly<Record<string, string>>) =>
    ids.map((id) => from[id] ?? `no probe ${id}`)
  const paint = (onMark: boolean) => {
    const [arrow = "", ground = "", ...apart] = !forced
      ? [onMark ? "card" : "foreground", "card", "chart-1", "chart-2", "danger"]
      : onMark
        ? ["canvas", "canvastext", "canvastext", "highlight"]
        : ["graytext", "canvas", "canvastext", "canvas", "highlight"]
    return {
      css: { fill: css[arrow], stroke: css[ground] },
      pixel: { arrow: pixel[arrow], ground: pixel[ground] },
      apart: { css: of(apart, css), pixel: of(apart, pixel) },
    }
  }
  return {
    free: paint(false),
    onMark: paint(true),
    bar: forced ? pixel.canvastext : pixel["chart-1"],
  }
}

type Paints = ReturnType<typeof paintsOf>

/** Each arrow's computed paint: its role's fill, the surface as its ground, painted under it. */
function expectPaint(drawn: Drawn, paints: Paints, width: number, at: string) {
  const counts = Object.fromEntries(Object.keys(ARROWS(width)).map((id) => [id, 0]))
  const onMark: Record<string, number> = {}
  for (const arrow of drawn.arrows) {
    counts[arrow.chart] = (counts[arrow.chart] ?? 0) + 1
    if (arrow.onMark) onMark[arrow.chart] = (onMark[arrow.chart] ?? 0) + 1
    const paint = arrow.onMark ? paints.onMark : paints.free
    expect({ fill: arrow.fill, stroke: arrow.stroke }, at).toEqual(paint.css)
    expect(arrow.paintOrder, at).toMatch(/^stroke/)
    for (const slot of paint.apart.css) expect(arrow.fill, `${at} ${slot}`).not.toBe(slot)
    if (arrow.onMark && arrow.cell) expect(["1", "2"], at).toContain(arrow.cell.band)
  }
  expect(counts, at).toEqual(ARROWS(width))
  expect(onMark, at).toEqual(ON_MARK(width))
}

/** "r,g,b" as the contrast check reads a colour. */
const rgbOf = (pixel: string) => {
  const [r = 0, g = 0, b = 0] = pixel.split(",").map((c) => Number(c) / 255)
  return { r, g, b, a: 1 }
}

type Arrow = Drawn["arrows"][number]

/** Whether two pixels stand 3:1 apart at least. */
const apart = (a: string, b: string) => contrastRatio(rgbOf(a), rgbOf(b)) > 3

/**
 * An arrow's head, and its stem, 3:1 at least against the pixel past its ground beside each, so it
 * never reads as its ground's outline alone: the stem where no dot covers it, and under forced
 * colours not in a cell of the middle band, whose mark ends under the head, so the stem crosses
 * the mark's edge. On a filled mark, the mark past its ground at both of its head's corners too.
 */
function expectStandsOff(arrow: Arrow, pixels: Readonly<Record<string, string>>, forced: boolean) {
  const { head = "", past = "", stem = "", beyond = "", where = "" } = pixels
  expect(apart(head, past), `${where} head ${head} past ${past}`).toBe(true)
  if (!arrow.dotted && !(forced && arrow.cell?.band === "3")) {
    expect(apart(stem, beyond), `${where} stem ${stem} beside ${beyond}`).toBe(true)
  }
  for (const corner of arrow.onMark ? [pixels.left ?? "", pixels.right ?? ""] : []) {
    expect(apart(head, corner), `${where} head ${head} at its corner ${corner}`).toBe(true)
  }
}

/** The charts whose arrows stand in a bar below zero, or under its end. */
const BELOW = ["net", "dense"]

/**
 * The pixels of each arrow in view: its stem's and its head's middle in its colour, the column
 * right of its stem its ground's; inside a bar below zero, the bar's colour a pixel further and
 * past its head's corners; and the arrow standing off what lies past its ground, the first pixel
 * past it on a mark or in a cell, which the mark or the band holds ({@link expectStandsOff}).
 */
async function expectPixels(
  page: Page,
  drawn: Drawn,
  paints: Paints,
  { forced, width, at }: { forced: boolean; width: number; at: string },
) {
  const shown = drawn.arrows.filter((arrow) => arrow.visible)
  // The stem's row read: 1.5 px over its foot, a small arrow's lower one, under its head's ground.
  const probes = shown.flatMap(({ x, foot, neck, half, onMark, cell }) => [
    { x: x - 0.5, y: foot - Math.min(1.5, foot - neck - 1.5) },
    { x: x + 0.5, y: neck - 0.5 },
    { x: x + 1.5, y: foot - Math.min(1.5, foot - neck - 1.5) },
    { x: x + 2.5, y: foot - Math.min(1.5, foot - neck - 1.5) },
    { x: x + half + (onMark || cell ? 1.5 : 2.5), y: neck - 0.5 },
    // The first pixel past the ground at the head's corners, where a miter reached 2.4 px.
    { x: x - half - 1.5, y: neck + 0.5 },
    { x: x + half + 1.5, y: neck + 0.5 },
  ])
  const read = await pixelsAt(page, probes)
  shown.forEach((arrow, i) => {
    const [stem = "", head = "", ground, beyond = "", past = "", left, right] = read.slice(
      i * 7,
      i * 7 + 7,
    )
    const where = `${at} ${arrow.chart} ${String(i)}`
    const paint = arrow.onMark ? paints.onMark : paints.free
    // Where a dot covers the stem's foot, its head alone shows.
    const seen = arrow.dotted ? [head] : [stem, head, ground]
    const expected = [paint.pixel.arrow, paint.pixel.arrow, paint.pixel.ground]
    expect(seen, where).toEqual(arrow.dotted ? [paint.pixel.arrow] : expected)
    for (const slot of paint.apart.pixel) expect(head, `${where} against ${slot}`).not.toBe(slot)
    if (BELOW.includes(arrow.chart) && arrow.onMark) {
      expect([beyond, left, right], `${where} the bar past the ground`).toEqual(
        Array.from({ length: 3 }, () => paints.bar),
      )
    }
    expectStandsOff(arrow, { head, past, stem, beyond, where, left, right }, forced)
  })
  expect(shown.filter((arrow) => BELOW.includes(arrow.chart))).toHaveLength(width > 360 ? 7 : 3)
}

/**
 * Each bar chart's arrow 2 px over its bar's end, or over the zero line where it draws none; below
 * zero inside its bar or under its end; every arrow of a bar or a line chart above the point
 * labels' line; a cell's arrow in its middle, a pixel of its band past its ground.
 */
function expectPlaces(drawn: Drawn, at: string) {
  const zeroOf = (chart: string) => drawn.zeros.find((z) => z.chart === chart)?.top ?? 0
  for (const arrow of drawn.arrows.filter((a) => ["bars", "stacked"].includes(a.chart))) {
    const under = drawn.marks.filter(
      (mark) => mark.chart === arrow.chart && Math.abs((mark.left + mark.right) / 2 - arrow.x) <= 1,
    )
    const where = `${at} ${arrow.chart} at ${String(arrow.x)}`
    if (under.length === 0) {
      // A lower bound of 0: no bar, the arrow over the zero line's row.
      expect(zeroOf(arrow.chart) - arrow.foot, where).toBe(2.5)
      continue
    }
    const top = Math.min(...under.map((mark) => mark.top))
    expect(top - arrow.foot, where).toBeGreaterThanOrEqual(2)
    expect(top - arrow.foot, where).toBeLessThan(3)
  }
  for (const arrow of drawn.arrows.filter((a) => BELOW.includes(a.chart))) {
    const zero = zeroOf(arrow.chart)
    // Above zero over its bar's end; below zero under the zero line, inside its bar where it holds
    // the arrow, else under its end.
    expect(arrow.foot < zero ? arrow.box.top : arrow.box.top - zero - 1, at).toBeGreaterThan(0)
    const bar = drawn.marks.find(
      (m) => m.chart === arrow.chart && Math.abs((m.left + m.right) / 2 - arrow.x) <= 1,
    )
    if (arrow.foot > zero && bar) {
      if (arrow.onMark) expect(arrow.foot, at).toBeLessThan(bar.bottom)
      else expect(arrow.box.top, at).toBeGreaterThanOrEqual(bar.bottom)
    }
  }
  for (const arrow of drawn.arrows.filter((a) => a.chart === "spark")) {
    expect(arrow.box.top - 1, `${at} spark`).toBeGreaterThanOrEqual(arrow.svg.top)
  }
  for (const arrow of drawn.arrows.filter((a) => a.cell === null && a.chart !== "spark")) {
    // The point labels' line, 24 px under the plot, starts where the plot's foot was.
    expect(arrow.box.bottom + 1, `${at} ${arrow.chart} over the labels`).toBeLessThanOrEqual(
      arrow.svg.bottom - 24,
    )
  }
  for (const arrow of drawn.arrows.filter((a) => a.cell !== null)) {
    const cell = arrow.cell ?? { left: 0, right: 0, top: 0, bottom: 0 }
    const where = `${at} ${arrow.chart} at ${String(arrow.x)}`
    expect((cell.left + cell.right) / 2 - arrow.x, where).toBeLessThanOrEqual(1)
    // The outline's box, its ground and a pixel of the band inside the edge's half on every side.
    expect(arrow.box.left - 2, where).toBeGreaterThanOrEqual(cell.left + 0.5)
    expect(arrow.box.right + 2, where).toBeLessThanOrEqual(cell.right - 0.5)
    expect(arrow.box.top - 2, where).toBeGreaterThanOrEqual(cell.top + 0.5)
    expect(arrow.box.bottom + 2, where).toBeLessThanOrEqual(cell.bottom - 0.5)
  }
}

describe("a lower bound on the plot, painted in every mode", () => {
  it.each(MODES)(
    "%s: an arrow in the foreground on its ground, apart from every slot, at 360 and 1240 px",
    TIMEOUT,
    async (mode, how) => {
      for (const width of WIDTHS) {
        const forced = how.forced === true
        const opened = await openBoundsPage({ browser, bundle }, { root: how.root, forced, width })
        const { page, problems } = opened
        const at = `${mode} ${String(width)}`
        try {
          const paints = paintsOf(await probesOf(page), forced)
          const drawn = await boundsOf(page)
          expectPaint(drawn, paints, width, at)
          await expectPixels(page, drawn, paints, { forced, width, at })
          expectPlaces(drawn, at)
          const rows = await page
            .locator("#bars table tr")
            .evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent)))
          expect(rows[2], at).toEqual(["Nov 21", "at least 300", "140", "1"])
          if (SHOTS) {
            const shot = `chart-bounds-${String(width)}-${mode.replace(/\s+/g, "-")}.png`
            await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
          }
          expect(problems, at).toEqual([])
        } finally {
          await opened.close()
        }
      }
    },
  )
})
