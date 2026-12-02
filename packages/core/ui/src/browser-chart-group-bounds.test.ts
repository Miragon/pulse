/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { openGroupBoundsPage } from "./browser-chart-group-bounds.test-support.js"
import { contrastRatio } from "./testing/contrast.js"

/**
 * A lower bound in a `ChartGroup` as Chromium paints it over the browser bundle (pulse-ui.js and
 * its stylesheet), on a card's surface, at 360 and 1240 px, in light, dark, high contrast
 * (`data-cd-kontrast`) and forced colours. Twenty days below zero whose bars on a phone are 11 px
 * wide, too narrow to hold an arrow and wide enough to take one, stand their arrows under their
 * bars' ends, and the plot keeps room under its lowest tick for them; the group's other charts,
 * the same days exact and a line, keep that room too, so in every mode the zero line and the
 * lowest tick lie on one row of each plot and equal values stand equally tall. Each arrow stands
 * above the point labels, fills in the foreground (GrayText under forced colours) on its ground of
 * the surface, and its head and stem stand 3:1 at least off what lies past its ground. At 1240 px
 * the bars hold their arrows, cut out of them (their paint is `browser-chart-bounds.test.ts`'s),
 * and no plot keeps room. The page: `browser-chart-group-bounds.test-support.ts`. Set
 * PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every mode at each width there.
 */

const TIMEOUT = { timeout: 90_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
const WIDTHS = [360, 1240]
/** Each chart's arrows, and how many are cut out of a bar: the days' where their bars hold one. */
const ARROWS = { net: 3, exact: 0, line: 2 }
const ON_MARK = (width: number) => ({ net: width > 360 ? 3 : 0, exact: 0, line: 0 })

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/**
 * Each chart of the page by its name, in page px: its drawing's box, its value axis' rows by their
 * labels and its bars' boxes from the drawing's top, and its arrows: the stem's middle and foot, the neck and the head's half
 * width (from the outline, whose first point is the stem's left foot), the box, whether it is cut
 * out of a mark, and the paint Chromium computes for it.
 */
const chartsOf = (page: Page) =>
  page.evaluate(() => {
    const boxOf = (node: Element) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    const charts = [
      ...document.querySelectorAll('[data-slot="bar-chart"], [data-slot="line-chart"]'),
    ]
    return charts.map((root) => {
      const svg = root.querySelector('[role="group"] svg')
      if (!svg) throw new Error("a chart without a drawing")
      const origin = svg.getBoundingClientRect()
      const arrows = [...root.querySelectorAll('[data-slot="chart-bound"]')].map((path) => {
        const [x0 = 0, foot = 0, neck = 0, corner = 0] = (path.getAttribute("d") ?? "")
          .slice(1)
          .split(/[\s,VHLZ]+/)
          .map(Number)
        const { fill, stroke } = getComputedStyle(path)
        return {
          x: origin.left + x0 + 1,
          foot: origin.top + foot,
          neck: origin.top + neck,
          half: x0 + 1 - corner,
          box: boxOf(path),
          onMark: (path.getAttribute("class") ?? "").includes("forced-colors:fill-[Canvas]"),
          fill,
          stroke,
        }
      })
      // Rows and bars from the drawing's top to a hundredth of a px, so the charts one under the
      // other compare.
      const down = (y: number) => Math.round((y - origin.top) * 100) / 100
      const rows = Object.fromEntries(
        [...root.querySelectorAll('[data-slot="chart-value-axis"] > g')].map((g) => [
          g.querySelector("text")?.textContent ?? "",
          down(g.querySelector("line")?.getBoundingClientRect().top ?? 0),
        ]),
      )
      const bars = [...root.querySelectorAll('path[data-slot="chart-mark"]')].map((mark) => {
        const { left, right, top, bottom } = boxOf(mark)
        return { left, right, top: down(top), bottom: down(bottom) }
      })
      const name = root.querySelector('[role="group"]')?.getAttribute("aria-label") ?? ""
      return { name, svg: boxOf(svg), rows, bars, arrows }
    })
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

/** The pixels Chromium paints at each of `points` (page px), as `r,g,b`, from one screenshot. */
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

type Charts = Awaited<ReturnType<typeof chartsOf>>
type Probes = Awaited<ReturnType<typeof probesOf>>

/** "r,g,b" as the contrast check reads a colour. */
const rgbOf = (pixel: string) => {
  const [r = 0, g = 0, b = 0] = pixel.split(",").map((c) => Number(c) / 255)
  return { r, g, b, a: 1 }
}
/** Whether two pixels stand 3:1 apart at least. */
const apart = (a: string, b: string) => contrastRatio(rgbOf(a), rgbOf(b)) > 3

/**
 * One scale across the group: each plot's zero line and lowest tick on the rows of the days', the
 * days exact drawing every bar as the days with their bounds do (a bound to its bound), and
 * every arrow's ground above the point labels' line, 24 px under the plot.
 */
function expectOneScale(charts: Charts, width: number, at: string) {
  const [net, ...others] = charts
  if (net === undefined) throw new Error(`${at}: no chart`)
  const lowest = (rows: Readonly<Record<string, number>>) => Math.max(...Object.values(rows))
  for (const chart of others) {
    const where = `${at} ${chart.name}`
    expect(chart.rows["0"], `${where} the zero line's row`).toBe(net.rows["0"])
    expect(lowest(chart.rows), `${where} the lowest tick's row`).toBe(lowest(net.rows))
  }
  const exact = charts.find((chart) => chart.name === "exact")
  expect(exact?.bars, `${at} equal values equally tall`).toEqual(net.bars)
  // On a phone the -40's arrow stands under its bar at the axis' foot: the lowest tick's line,
  // half a pixel over the plot's foot without room, rises 11 px for it.
  const room = net.svg.bottom - net.svg.top - 24 - lowest(net.rows) + 0.5
  expect(room, `${at} the room under the lowest tick`).toBe(width > 360 ? 0 : 11)
  for (const chart of charts) {
    for (const arrow of chart.arrows) {
      expect(arrow.box.bottom + 1, `${at} ${chart.name} over the labels`).toBeLessThanOrEqual(
        chart.svg.bottom - 24,
      )
    }
  }
}

/**
 * Each arrow's count, its computed paint, and for each arrow not cut out of a mark its pixels: its
 * stem and head in its colour, the column beside the stem its ground's, its head unlike every
 * slot's colour, and its head and stem 3:1 off the pixel past their ground.
 */
async function expectArrows(
  page: Page,
  charts: Charts,
  probes: Probes,
  { at, width, forced }: { at: string; width: number; forced: boolean },
) {
  const [fill = "", ground = "", ...slots] = forced
    ? ["graytext", "canvas", "canvastext", "highlight"]
    : ["foreground", "card", "chart-1", "chart-2", "danger"]
  const counts = Object.fromEntries(charts.map((chart) => [chart.name, chart.arrows.length]))
  const onMark = Object.fromEntries(
    charts.map((chart) => [chart.name, chart.arrows.filter((a) => a.onMark).length]),
  )
  expect(counts, at).toEqual(ARROWS)
  expect(onMark, at).toEqual(ON_MARK(width))
  const free = charts.flatMap((chart) =>
    chart.arrows.filter((a) => !a.onMark).map((arrow) => ({ ...arrow, chart: chart.name })),
  )
  for (const arrow of free) {
    expect({ fill: arrow.fill, stroke: arrow.stroke }, at).toEqual({
      fill: probes.css[fill],
      stroke: probes.css[ground],
    })
  }
  const probesAt = free.flatMap(({ x, foot, neck, half }) => [
    { x: x - 0.5, y: foot - 1.5 },
    { x: x + 0.5, y: neck - 0.5 },
    { x: x + 1.5, y: foot - 1.5 },
    { x: x + 2.5, y: foot - 1.5 },
    { x: x + half + 2.5, y: neck - 0.5 },
  ])
  const read = await pixelsAt(page, probesAt)
  free.forEach((arrow, i) => {
    const [stem = "", head = "", beside, beyond = "", past = ""] = read.slice(i * 5, i * 5 + 5)
    const where = `${at} ${arrow.chart} ${String(i)}`
    const [arrowPixel, groundPixel] = [probes.pixel[fill], probes.pixel[ground]]
    expect([stem, head, beside], where).toEqual([arrowPixel, arrowPixel, groundPixel])
    for (const slot of slots) expect(head, `${where} against ${slot}`).not.toBe(probes.pixel[slot])
    expect(apart(head, past), `${where} head ${head} past ${past}`).toBe(true)
    expect(apart(stem, beyond), `${where} stem ${stem} beside ${beyond}`).toBe(true)
  })
}

describe("a lower bound in a ChartGroup, painted in every mode", () => {
  it.each(MODES)(
    "%s: one zero row and one scale beside the arrows' room, at 360 and 1240 px",
    TIMEOUT,
    async (mode, how) => {
      for (const width of WIDTHS) {
        const forced = how.forced === true
        const opened = await openGroupBoundsPage(
          { browser, bundle },
          { root: how.root, forced, width },
        )
        const { page, problems } = opened
        const at = `${mode} ${String(width)}`
        try {
          const charts = await chartsOf(page)
          expect(
            charts.map((chart) => chart.name),
            at,
          ).toEqual(["net", "exact", "line"])
          expectOneScale(charts, width, at)
          await expectArrows(page, charts, await probesOf(page), { at, width, forced })
          if (SHOTS) {
            const shot = `chart-group-bounds-${String(width)}-${mode.replace(/\s+/g, "-")}.png`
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
