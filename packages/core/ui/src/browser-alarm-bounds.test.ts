/// <reference types="node" />
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { ALARM_BOUND_CARDS, alarmBoundsPage } from "./browser-alarm-bounds.test-support.js"
import { MODES } from "./browser-chart-references.test-support.js"
import { openHeatPage, probesOf } from "./browser-heat-grid.test-support.js"
import { viewportShots } from "./browser-viewport.test-support.js"
import { contrastRatio } from "./testing/contrast.js"

/**
 * A page's alarm (`kind: "alarm"`, #768 slice 6) with lower bounds (slice 17) as Chromium paints
 * them over the browser bundle, at 360 and 1240 px, in light, dark, high contrast
 * (`data-cd-kontrast`) and forced colours. The alarm's bars take an arrow from 11 px only, none on
 * bars of 10 px, beside a stack too, each arrow and its ground inside its bar's columns: on its
 * rows the three columns either side paint as with the arrows hidden, in the mode's paint and with
 * each arrow and its ground in one colour of its own. Below zero an alarm bar of 24 px holds its
 * arrow cut out of it in the surface (the canvas, its ground CanvasText, under forced colours), the
 * bar 3:1 off its head past its corners; a cell of an alarm grid and calendar holds one on each of
 * the five red bands, cut out of bands 1 and 2, its head 3:1 off the band past its ground. Every
 * arrow stands above the point labels, the table says "at least", the line's legend names its two
 * series and no arrow. The page drawn with `kind: "incident"` under the same labels paints the
 * same pixels: an alarm's arrow is an incident's. The page: `browser-alarm-bounds.test-support.ts`.
 * Set PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every card there, with the
 * contrast read on each band.
 */

const TIMEOUT = { timeout: 180_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
const WIDTHS = [360, 1240]
type Card = (typeof ALARM_BOUND_CARDS)[number]["id"]
/** Each card's arrows: none on bars of 10 px, every lower bound's from 11 px, a cell's in each band. */
const ARROWS: Record<Card, number> = {
  ...{ "one-10": 0, "one-11": 6, "one-wide": 6, "stack-10": 0, "stack-11": 6 },
  ...{ line: 3, grid: 5, calendar: 5 },
}
/** How many lie on a filled mark: in the alarm's bars of 24 px below zero, in bands 1 and 2. */
const ON_MARK = { "one-wide": 3, grid: 2, calendar: 2 }
/** How many cells of each card's table say "at least": its bounds, and a stack's wholes. */
const AT_LEAST: Record<Card, number> = {
  ...{ "one-10": 6, "one-11": 6, "one-wide": 6, "stack-10": 9, "stack-11": 9 },
  ...{ line: 3, grid: 5, calendar: 5 },
}
const BARS = ["one-10", "one-11", "one-wide", "stack-10", "stack-11"]
/** The head's contrast with the band past its ground, by mode, card and band. */
const CONTRAST: Record<string, Record<string, number>> = {}

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
  if (SHOTS) writeFileSync(join(SHOTS, "alarm-bounds-contrast.json"), JSON.stringify(CONTRAST))
})

/** Every arrow in page px (as `browser-chart-bounds.test.ts` reads it), the bars, the words. */
const drawnOf = (page: Page) =>
  page.evaluate(() => {
    const boxOf = (node: Element) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    const arrows = [...document.querySelectorAll('[data-slot="chart-bound"]')].map((path) => {
      const svg = path.closest("svg") as SVGElement
      const origin = svg.getBoundingClientRect()
      const [x0 = 0, foot = 0, neck = 0, corner = 0] = (path.getAttribute("d") ?? "")
        .slice(1)
        .split(/[\s,VHLZ]+/)
        .map(Number)
      const { fill, stroke } = getComputedStyle(path)
      return {
        card: path.closest("main > div")?.id ?? "",
        x: origin.left + x0 + 1,
        foot: origin.top + foot,
        neck: origin.top + neck,
        half: x0 + 1 - corner,
        onMark: (path.getAttribute("class") ?? "").includes("forced-colors:fill-[Canvas]"),
        box: boxOf(path),
        svg: boxOf(svg),
        band: path.closest('[data-slot="heat-cell"]')?.getAttribute("data-band") ?? null,
        fill,
        stroke,
      }
    })
    const bars = [...document.querySelectorAll('main > div [data-slot="chart-mark"]')].map((m) => ({
      card: m.closest("main > div")?.id ?? "",
      slot: m.getAttribute("data-series"),
      ...boxOf(m),
    }))
    const words = Object.fromEntries(
      [...document.querySelectorAll("main > div")].map((card) => [
        card.id,
        [...card.querySelectorAll("table td")].filter((td) => td.textContent.startsWith("at least"))
          .length,
      ]),
    )
    const legend = document.querySelector('#line [data-slot="chart-legend"]')
    return {
      arrows,
      bars,
      words,
      legend: legend?.textContent,
      legendArrows: legend?.querySelectorAll('[data-slot="chart-bound"]').length,
    }
  })

type Drawn = Awaited<ReturnType<typeof drawnOf>>
type Arrow = Drawn["arrows"][number]
type Box = Drawn["bars"][number]

/**
 * The pixels at each of `points` (page px), as `r,g,b`, from the viewport's screenshots across the
 * page (a card of 400 px is wider than a phone's): the last one that starts left of the point.
 */
async function pixelsAt(page: Page, points: readonly { x: number; y: number }[]) {
  const shots = await viewportShots(page)
  const tiles = shots.map(({ left, png }) => ({ left, data: png.toString("base64") }))
  return page.evaluate(
    async ({ tiles, at }) => {
      const read = await Promise.all(
        tiles.map(async ({ left, data }) => {
          const image = new Image()
          image.src = `data:image/png;base64,${data}`
          await image.decode()
          const canvas = Object.assign(document.createElement("canvas"), {
            width: image.width,
            height: image.height,
          })
          const ctx = canvas.getContext("2d", { willReadFrequently: true })
          if (ctx === null) throw new Error("no canvas")
          ctx.drawImage(image, 0, 0)
          return { left, ctx }
        }),
      )
      return at.map(({ x, y }) => {
        const tile = read.filter(({ left }) => left <= Math.floor(x)).at(-1)
        if (tile === undefined) throw new Error(`no screenshot holds ${String(x)}`)
        const pixel = tile.ctx.getImageData(Math.floor(x) - tile.left, Math.floor(y), 1, 1)
        return [...pixel.data].slice(0, 3).join(",")
      })
    },
    { tiles, at: points },
  )
}

/** The page's pixels as its viewport's screenshots across it hold them, one buffer to compare. */
const pagePixels = async (page: Page) =>
  Buffer.concat((await viewportShots(page)).map(({ png }) => png))

/** A probe's colour as a canvas paints it, `r,g,b`. */
const pixelOf = (page: Page, colour: string) =>
  page.evaluate((c) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
  }, colour)

const ratio = (a: string, b: string) => {
  const [p, q] = [a, b].map((c) => {
    const [r = 0, g = 0, bl = 0] = c.split(",").map((n) => Number(n) / 255)
    return { r, g, b: bl, a: 1 }
  })
  return contrastRatio(p ?? { r: 0, g: 0, b: 0, a: 1 }, q ?? { r: 0, g: 0, b: 0, a: 1 })
}

/** A ratio to two decimals, as the contrast record keeps it. */
const hundredths = (n: number) => Math.round(n * 100) / 100

/** The bar an arrow marks: the one its stem's middle lies over, a stack's parts as one. */
function barOf(drawn: Drawn, arrow: Arrow): Box {
  const under = drawn.bars.filter(
    (b) => b.card === arrow.card && Math.abs((b.left + b.right) / 2 - arrow.x) <= 1,
  )
  const [first] = under
  if (first === undefined)
    throw new Error(`${arrow.card}: an arrow at ${String(arrow.x)} on no bar`)
  const top = Math.min(...under.map((b) => b.top))
  return { ...first, top, bottom: Math.max(...under.map((b) => b.bottom)) }
}

/** Counts, paint, place and words: what the page draws for each lower bound. */
async function expectDrawn(page: Page, drawn: Drawn, forced: boolean, at: string) {
  const css = await probesOf(page)
  const counts = Object.fromEntries(ALARM_BOUND_CARDS.map((c) => [c.id, 0]))
  const onMark: Record<string, number> = {}
  for (const arrow of drawn.arrows) {
    counts[arrow.card] = (counts[arrow.card] ?? 0) + 1
    if (arrow.onMark) onMark[arrow.card] = (onMark[arrow.card] ?? 0) + 1
    const [fill, stroke] = forced
      ? arrow.onMark
        ? [css.canvas, css.canvastext]
        : [css.graytext, css.canvas]
      : [arrow.onMark ? css.card : css.foreground, css.card]
    const where = `${at} ${arrow.card} at ${String(arrow.x)}`
    expect({ fill: arrow.fill, stroke: arrow.stroke }, where).toEqual({ fill, stroke })
    if (arrow.band) expect(arrow.onMark, where).toBe(["1", "2"].includes(arrow.band))
    if (arrow.band === null) {
      expect(arrow.box.bottom + 1, `${where} over the labels`).toBeLessThanOrEqual(
        arrow.svg.bottom - 24,
      )
    }
    if (!BARS.includes(arrow.card)) continue
    const bar = barOf(drawn, arrow)
    if (!arrow.card.startsWith("stack")) expect(bar.slot, where).toBe("danger")
    expect(arrow.box.left - 1, where).toBeGreaterThanOrEqual(bar.left - 0.01)
    expect(arrow.box.right + 1, where).toBeLessThanOrEqual(bar.right + 0.01)
  }
  expect(counts, at).toEqual(ARROWS)
  expect(onMark, at).toEqual(ON_MARK)
  expect(drawn.words, at).toEqual(AT_LEAST)
  expect([drawn.legend, drawn.legendArrows], at).toEqual(["ShippedLate shipments", 0])
}

/**
 * Each arrow's stem and head in its paint on its ground, 3:1 off what lies past its ground (the
 * stem but in a band 3 cell under forced colours, whose mark ends under the head), and on a mark
 * the mark at its head's corners too; each band's ratio kept in {@link CONTRAST}.
 */
async function expectPixels(page: Page, drawn: Drawn, forced: boolean, at: string) {
  const css = await probesOf(page)
  const paint = async (onMark: boolean) =>
    Promise.all(
      (forced
        ? onMark
          ? ["canvas", "canvastext"]
          : ["graytext", "canvas"]
        : [onMark ? "card" : "foreground", "card"]
      ).map((id) => pixelOf(page, css[id] ?? "")),
    )
  const [free, mark] = [await paint(false), await paint(true)]
  const probes = drawn.arrows.flatMap(({ x, foot, neck, half, onMark, band }) => {
    const row = foot - Math.min(1.5, foot - neck - 1.5)
    return [
      ...[
        { x: x - 0.5, y: row },
        { x: x + 0.5, y: neck - 0.5 },
        { x: x + 1.5, y: row },
      ],
      ...[
        { x: x + 2.5, y: row },
        { x: x + half + (onMark || band ? 1.5 : 2.5), y: neck - 0.5 },
      ],
      ...[
        { x: x - half - 1.5, y: neck + 0.5 },
        { x: x + half + 1.5, y: neck + 0.5 },
      ],
    ]
  })
  const read = await pixelsAt(page, probes)
  const ratios: Record<string, number> = {}
  drawn.arrows.forEach((arrow, i) => {
    const [stem = "", head = "", ground, beyond = "", past = "", left = "", right = ""] =
      read.slice(i * 7, i * 7 + 7)
    const where = `${at} ${arrow.card} ${String(i)}`
    const [ink, base] = arrow.onMark ? mark : free
    expect([stem, head, ground], where).toEqual([ink, ink, base])
    expect(ratio(head, past), `${where} head ${head} past ${past}`).toBeGreaterThan(3)
    if (!(forced && arrow.band === "3")) {
      expect(ratio(stem, beyond), `${where} stem ${stem} beside ${beyond}`).toBeGreaterThan(3)
    }
    for (const corner of arrow.onMark ? [left, right] : []) {
      expect(ratio(head, corner), `${where} head ${head} at ${corner}`).toBeGreaterThan(3)
    }
    if (arrow.band) ratios[`${arrow.card} ${arrow.band}`] = hundredths(ratio(head, past))
    if (arrow.onMark && !arrow.band) ratios[`${arrow.card} bar`] = hundredths(ratio(head, left))
  })
  CONTRAST[at] = ratios
}

/** The arrows whole in one colour no mode paints, their ground too, or hidden. */
const FOOTPRINT = `[data-slot="chart-bound"] {
  fill: rgb(255, 0, 255) !important; stroke: rgb(255, 0, 255) !important;
  forced-color-adjust: none !important;
}`
const HIDDEN = '[data-slot="chart-bound"] { visibility: hidden !important }'

/**
 * No arrow pixel outside its bar's columns: beside each bar, on its arrow's rows and a row more
 * either way, the three columns either side paint as with the arrows hidden, both as the mode
 * paints them and in each arrow's footprint, while its stem does not. It takes its styles off
 * again, and each stem paints as before.
 */
async function expectNoOverhang(page: Page, drawn: Drawn, at: string) {
  const arrows = drawn.arrows.filter((a) => BARS.includes(a.card))
  const reads = arrows.map((arrow) => {
    const bar = barOf(drawn, arrow)
    const columns = [1, 2, 3].flatMap((i) => [
      Math.floor(bar.left) - i,
      Math.ceil(bar.right) + i - 1,
    ])
    const top = Math.floor(arrow.box.top) - 2
    const rows = Array.from({ length: Math.ceil(arrow.box.bottom) - top + 2 }, (_, i) => top + i)
    const beside = rows.flatMap((y) => columns.map((x) => ({ x: x + 0.5, y: y + 0.5 })))
    return [{ x: arrow.x - 0.5, y: arrow.foot - 1.5 }, ...beside]
  })
  const points = reads.flat()
  const shown = await pixelsAt(page, points)
  const footprint = await page.addStyleTag({ content: FOOTPRINT })
  const marked = await pixelsAt(page, points)
  const hidden = await page.addStyleTag({ content: HIDDEN })
  const bare = await pixelsAt(page, points)
  for (const tag of [footprint, hidden]) await tag.evaluate((node) => (node as Element).remove())
  const stems = reads.map(([stem]) => stem ?? { x: 0, y: 0 })
  const starts = reads.map((_, a) => reads.slice(0, a).flat().length)
  const again = await pixelsAt(page, stems)
  expect(again, `${at}: the arrows paint again`).toEqual(starts.map((k) => shown[k]))
  let i = 0
  reads.forEach((read, a) => {
    const where = `${at} ${arrows[a]?.card ?? ""} at ${String(arrows[a]?.x)}`
    expect([shown[i] === bare[i], marked[i]], `${where} its stem`).toEqual([false, "255,0,255"])
    const moved = read
      .slice(1)
      .filter(
        (_, k) => shown[i + 1 + k] !== bare[i + 1 + k] || marked[i + 1 + k] !== bare[i + 1 + k],
      )
    expect(moved, `${where} beside its bar`).toEqual([])
    i += read.length
  })
}

/**
 * Keeps each card's screenshot of the alarm's page in `SHOTS`, if set, the page as it drew it. A
 * card wider than the viewport (400 px at 360) comes last, the viewport grown to the page's width,
 * since a capture past the viewport loses forced colours' palette
 * (`browser-viewport.test-support.ts`): the page computes the same colours after the shots.
 */
async function keepShots(page: Page, mode: string, width: number) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  const colours = await probesOf(page)
  const wide = ALARM_BOUND_CARDS.filter(({ card }) => card !== null && card > width)
  const cards = [...ALARM_BOUND_CARDS.filter((card) => !wide.includes(card)), ...wide]
  for (const card of cards) {
    if (card === wide[0]) {
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      await page.setViewportSize({ width: pageWidth, height: page.viewportSize()?.height ?? 0 })
    }
    const name = `alarm-bounds-${card.id}--${mode.replace(/ /g, "-")}--${String(width)}.png`
    await page.locator(`#${card.id}`).screenshot({ path: join(SHOTS, name) })
  }
  const at = `${mode} ${String(width)}: the shots keep the page's colours`
  expect(await probesOf(page), at).toEqual(colours)
}

describe.each(MODES)("an alarm's lower bounds in %s", (mode, { root, forced = false }) => {
  it(
    "draw an arrow where incidents' would, inside its bar or cell, at 360 and 1240 px",
    TIMEOUT,
    async () => {
      for (const width of WIDTHS) {
        const at = `${mode} ${String(width)}`
        const alarm = await openHeatPage(
          { browser, bundle },
          root,
          forced,
          alarmBoundsPage("alarm", width),
        )
        let painted: Buffer
        try {
          const drawn = await drawnOf(alarm.page)
          await expectDrawn(alarm.page, drawn, forced, at)
          await expectPixels(alarm.page, drawn, forced, at)
          painted = await pagePixels(alarm.page)
          await expectNoOverhang(alarm.page, drawn, at)
          await keepShots(alarm.page, mode, width)
          expect(alarm.problems, at).toEqual([])
        } finally {
          await alarm.close()
        }
        const page = alarmBoundsPage("incident", width)
        const incidents = await openHeatPage({ browser, bundle }, root, forced, page)
        try {
          const same = (await pagePixels(incidents.page)).equals(painted)
          expect(same, `${at}: the page of incidents paints other pixels`).toBe(true)
          expect(incidents.problems, at).toEqual([])
        } finally {
          await incidents.close()
        }
      }
    },
  )
})
