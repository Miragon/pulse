/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import {
  CHARTS,
  LINES,
  misplaced,
  MODES,
  openPage,
  WORDS,
} from "./browser-chart-references.test-support.js"

/**
 * A chart's reference lines as Chromium paints them over the browser bundle (pulse-ui.js and its
 * stylesheet, the Playwright pin CI installs), in the system's sans-serif font as a Claude
 * artifact sets them, in each mode a chart keeps its look in: light, dark, high contrast
 * (`data-cd-kontrast`) and forced colours, and at a reader's larger font size. In every one each
 * reference is a dashed hairline in the muted foreground (CanvasText under forced colours, where
 * every line of the plot is), no ramp step and no tone, its dash one the zero line, the crosshair
 * and the second series do not take, painted on a ground of the surface its own row high: along
 * its row, over a bar and over a tick's hairline alike, only the dash and the surface show, and
 * the zero line a row beside it keeps its ink. Its words sit inside the plot by their own line,
 * two dashes of it showing beside them at least, never across another line it draws (another
 * reference's dash, the zero line, whether a reference at zero names it or not) nor over other
 * words, ringed in the surface, and the crosshair leaves them room; a reference at zero keeps the
 * zero line solid. The page, its bench and the rule: `browser-chart-references.test-support.ts`.
 * Set PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every mode there.
 */

const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

const open = (root: string, forced = false) => openPage({ browser, bundle }, root, forced)

/** What a chart paints: its plot's box, its references' lines and words, the roles they take. */
const drawn = (page: Page, id: string) =>
  page.evaluate((chartId) => {
    const chart = document.getElementById(chartId)
    const grid = [...(chart?.querySelectorAll('[data-slot="chart-value-axis"] line') ?? [])]
    const svg = chart?.querySelector('[role="group"] > svg')
    const zero = grid.find((line) => line.classList.contains("stroke-muted-foreground"))
    if (!svg || !zero) throw new Error(`${chartId} draws no plot, or no zero line`)
    const references = [...svg.querySelectorAll('[data-slot="chart-reference"]')]
    const rowOf = (line: Element) => line.getBoundingClientRect().top
    const rows = grid.map(rowOf)
    const box = svg.getBoundingClientRect()
    const style = (node: Element) => getComputedStyle(node)
    // Each stretch a dash paints, `M x y H x2` in the drawing's px, on the page.
    const stretches = (line: Element) =>
      [...(line.getAttribute("d") ?? "").matchAll(/M([\d.]+) [\d.]+ H([\d.]+)/g)].map(
        ([, from = "0", to = "0"]) => [box.left + Number(from), box.left + Number(to)],
      )
    return {
      plot: {
        left: grid[0]?.getBoundingClientRect().left ?? 0,
        right: box.right,
        top: Math.min(...rows),
        foot: Math.max(...rows) + 1,
        svgTop: box.top,
      },
      grid: rows,
      lines: references.map((line) => ({
        y: rowOf(line),
        stretches: stretches(line),
        stroke: style(line).stroke,
        width: style(line).strokeWidth,
        dash: style(line).strokeDasharray,
      })),
      words: [...svg.querySelectorAll('[data-slot="chart-reference-label"]')].map((text) => {
        const at = text.getBoundingClientRect()
        const { fill, stroke, paintOrder } = style(text)
        const { left, right, top, bottom } = at
        return { text: text.textContent, fill, stroke, paintOrder, left, right, top, bottom }
      }),
      zero: style(zero).strokeDasharray,
      zeroRow: rowOf(zero),
      legend: chart?.querySelector('[data-slot="chart-legend"]')?.textContent ?? "",
      // A bar chart's bars (a line chart's marks are groups).
      bars: [...svg.querySelectorAll('path[data-slot="chart-mark"]')].map((bar) => {
        const { left, right, top, bottom } = bar.getBoundingClientRect()
        return { left, right, top, bottom }
      }),
    }
  }, id)

type Drawn = Awaited<ReturnType<typeof drawn>>

/** Each pixel of a row of the page from `left` to `right`, its channels 0 to 255. */
async function rowOfPixels(page: Page, row: { y: number; left: number; right: number }) {
  const clip = {
    x: Math.ceil(row.left),
    y: Math.floor(row.y),
    width: Math.floor(row.right - row.left),
    height: 1,
  }
  const png = (await page.screenshot({ clip })).toString("base64")
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = 1
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.drawImage(image, 0, 0)
    const rgba = [...ctx.getImageData(0, 0, image.width, 1).data]
    return Array.from({ length: image.width }, (_, i) => rgba.slice(i * 4, i * 4 + 3).join(","))
  }, png)
}

/** Computed colours (any CSS colour) as the pixel strings `r,g,b` a canvas paints them in. */
const pixelsOf = (page: Page, colours: readonly string[]) =>
  page.evaluate((css) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    return css.map((colour) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = colour
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
    })
  }, colours)

/**
 * The colours a chart's reference rows paint where no words lie: each row read from the plot's
 * left to its right, words and the 3 px beside them left out, as the set of pixels it holds.
 */
async function rowColours(page: Page, chart: Drawn): Promise<string[]> {
  const colours = new Set<string>()
  for (const line of chart.lines) {
    const row = { y: line.y, left: chart.plot.left + 1, right: chart.plot.right - 1 }
    const pixels = await rowOfPixels(page, row)
    const start = Math.ceil(row.left)
    pixels.forEach((pixel, i) => {
      const x = start + i + 0.5
      if (!chart.words.some((word) => word.left - 3 < x && x < word.right + 3)) colours.add(pixel)
    })
  }
  return [...colours].sort()
}

/**
 * The colours each reference row paints inside each bar it crosses (its edges left out), one set
 * per bar: the dash and the surface where the line reads over the bar, the bar's own colour
 * where it vanishes into it.
 */
async function overBars(page: Page, chart: Drawn): Promise<string[][]> {
  const sets: string[][] = []
  for (const line of chart.lines) {
    for (const bar of chart.bars.filter((b) => b.top < line.y - 2 && line.y + 3 < b.bottom)) {
      const pixels = await rowOfPixels(page, {
        y: line.y,
        left: bar.left + 1,
        right: bar.right - 1,
      })
      sets.push([...new Set(pixels)].sort())
    }
  }
  return sets
}

/** Whether the crosshair paints where the reference's words are, and where it runs clear. */
const crosshairAt = (page: Page) =>
  page.evaluate(() => {
    const crosshair = document.querySelector('#lines [data-slot="chart-crosshair"]')
    const word = document.querySelector('#lines [data-slot="chart-reference-label"]')
    if (!crosshair || !word) throw new Error("no crosshair, or no words")
    const x = crosshair.getBoundingClientRect().left
    const box = word.getBoundingClientRect()
    const hits = (y: number) => document.elementsFromPoint(x, y).includes(crosshair)
    return {
      inWords: box.left < x && x < box.right,
      through: [box.top + 1, (box.top + box.bottom) / 2, box.bottom - 1].map(hits),
      clear: [box.top - 6, box.bottom + 6].map(hits),
    }
  })

/** The page's colour probes: the muted foreground, the ramp's first step, danger, the surface. */
const probesOf = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      ["muted", "ramp", "danger", "surface"].map((id) => {
        const style = getComputedStyle(document.getElementById(id) as Element)
        return [id, id === "surface" ? style.backgroundColor : style.color]
      }),
    ),
  )

describe("a chart's reference lines, painted in every mode", () => {
  it("are held to a rule that names each way words break it", () => {
    // The suite passes only where its rule can fail: a line at 60 and the zero line at 120, a
    // word 15 px high beside the line, over it, across another, past the plot or by no line.
    const plot = { left: 40, right: 360, top: 10, foot: 170, svgTop: 0 }
    const at = (top: number, left = 50, text = "Limit: 400") => ({
      text,
      top,
      bottom: top + 15,
      left,
      right: left + 60,
    })
    const dash = (y: number, stretches = [[40, 360]]) => ({ y, stretches })
    const chart = (words: ReturnType<typeof at>[], lines = [dash(60)], zeroRow = 120) => ({
      plot,
      grid: [10, 120, 170],
      lines,
      words,
      zeroRow,
    })
    const name = 'top: "Limit: 400"'
    expect(misplaced("top", chart([at(41)]))).toEqual([])
    expect(misplaced("top", chart([at(64)]))).toEqual([])
    expect(
      misplaced(
        "top",
        chart(
          [at(52)],
          [
            dash(60, [
              [40, 48],
              [112, 360],
            ]),
          ],
        ),
      ),
    ).toEqual([])
    expect(misplaced("top", chart([at(52)]))).toEqual([`${name} across a dash`])
    expect(misplaced("top", chart([at(41)], [dash(60)], 50))).toEqual([
      `${name} across the zero line`,
    ])
    expect(misplaced("top", chart([at(90)]))).toEqual([`${name} away from its line`])
    expect(misplaced("top", chart([at(110)]))).toEqual([
      `${name} across the zero line`,
      `${name} away from its line`,
      `${name} across a hairline`,
    ])
    expect(misplaced("top", chart([at(41, 320)]))).toEqual([`${name} past the plot's side`])
    expect(misplaced("top", chart([at(5)], [dash(25)]))).toEqual([
      `${name} above the plot`,
      `${name} across a hairline`,
    ])
    expect(misplaced("top", chart([at(160)], [dash(156)]))).toEqual([
      `${name} below the plot`,
      `${name} across a hairline`,
    ])
    // Two on one row: over each other. A reference at zero: the zero line is its own.
    const pair = chart([at(41, 50, "Target: 500"), at(41, 80)], [dash(60), dash(60)])
    expect(misplaced("close", pair)).toEqual(['close: "Target: 500" over "Limit: 400"'])
    const zero = chart([at(101, 50, "Break-even: 0"), at(64, 50, "Floor: -15")])
    expect(misplaced("floor", zero)).toEqual([])
    // Words on their line as wide as the plot: a dash drawn empty, or a stub of one dash.
    expect(misplaced("top", chart([at(52, 40)], [dash(60, [])]))).toEqual([
      "top: the line at 60 shows no two dashes",
    ])
    expect(misplaced("top", chart([at(52, 40)], [dash(60, [[102, 112]])]))).toEqual([
      "top: the line at 60 shows no two dashes",
    ])
  })

  it.each(MODES)("%s: a neutral dash with its words in the plot", TIMEOUT, async (mode, how) => {
    const { page, problems, close } = await open(how.root, how.forced === true)
    try {
      const charts = await Promise.all(CHARTS.map((id) => drawn(page, id)))
      expect(charts.flatMap((chart, i) => misplaced(CHARTS[i] ?? "", chart))).toEqual([])
      const probes = await probesOf(page)
      const words = charts.flatMap((chart) => chart.words)
      expect(words.map((word) => word.text)).toEqual(WORDS)
      for (const line of charts.flatMap((chart) => chart.lines)) {
        // The muted foreground, never a ramp step or a tone; CanvasText under forced colours.
        expect(line).toMatchObject({ stroke: probes.muted, width: "1px", dash: "4px, 3px" })
        if (!how.forced) expect([probes.ramp, probes.danger]).not.toContain(line.stroke)
      }
      for (const word of words) {
        expect(word).toMatchObject({ fill: probes.muted, stroke: probes.surface })
        expect(word.paintOrder).toMatch(/^stroke/)
      }
      // Along each reference's row only the dash and the surface show: over the bars that rise
      // past it (forced colours paint both CanvasText), over a tick's hairline, in every gap.
      const shown = (await pixelsOf(page, [probes.muted ?? "", probes.surface ?? ""])).sort()
      for (const [i, chart] of charts.entries()) {
        if (chart.lines.length > 0) expect(await rowColours(page, chart), CHARTS[i]).toEqual(shown)
      }
      // Inside each bar it crosses, the dash on the surface: under forced colours the bars and
      // the dash are both CanvasText, so only the ground keeps the line there.
      const crossed = [...(await overBars(page, charts[0])), ...(await overBars(page, charts[6]))]
      expect(crossed).toEqual([2, 7].flatMap((bars) => Array.from({ length: bars }, () => shown)))
      // Solid where the reference is dashed, the zero line under a reference at zero too, and
      // no dash drawn there; the second series takes a dash of its own.
      expect(charts.map((chart) => chart.zero)).toEqual(CHARTS.map(() => "none"))
      expect(charts.map((chart) => chart.lines.length)).toEqual(LINES)
      expect(charts.map((chart) => chart.legend)).toEqual(
        CHARTS.map((id) => (id === "lines" || id === "over" ? "OrdersReturns" : "")),
      )
      const second = page.locator('#lines [data-series="second"] path')
      expect(await second.evaluate((path) => getComputedStyle(path).strokeDasharray)).toBe(
        "6px, 4px",
      )
      await page.getByRole("group", { name: "lines" }).focus()
      await page.keyboard.press("Home")
      const crosshair = page.locator('#lines [data-slot="chart-crosshair"]')
      expect(await crosshair.evaluate((path) => getComputedStyle(path).strokeDasharray)).toBe(
        "none",
      )
      expect(await crosshairAt(page)).toEqual({
        inWords: true,
        through: [false, false, false],
        clear: [true, true],
      })
      if (SHOTS) {
        const shot = `chart-references-${mode.replace(/\s+/g, "-")}.png`
        await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
      }
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })

  it.each([20, 24])(
    "at a %i px root: the words measured at it, inside the plot by their own line",
    TIMEOUT,
    async (root) => {
      // Chrome's "Large" and "Very large": the labels 16.25 and 19.5 px. The room above the plot
      // grows with them: the edge charts' limits keep their words on their own line, none across
      // the target's, the long one cut to what leaves two dashes of it showing, and the floor's
      // words stay off the zero line, whether the break-even names it or not.
      const style = ` data-theme="light" style="font-size: ${String(root)}px"`
      const { page, problems, close } = await open(style)
      try {
        const charts = await Promise.all(CHARTS.map((id) => drawn(page, id)))
        expect(charts.flatMap((chart, i) => misplaced(CHARTS[i] ?? "", chart))).toEqual([])
        expect(charts.map((chart) => chart.lines.length)).toEqual(LINES)
        const words = charts.flatMap((chart) => chart.words.map((word) => word.text))
        expect(words).toHaveLength(WORDS.length)
        expect(words[5]).toMatch(/^Agreed time .+…: 1h 0m$/)
        expect(words[5]?.length).toBeLessThan(WORDS[5]?.length ?? 0)
        for (const i of [16, 18]) {
          expect(words[i]).toMatch(/^Contractual limit.*…: 1,000$/)
          expect(words[i]?.length).toBeLessThan(WORDS[i]?.length ?? 0)
        }
        if (SHOTS) {
          const shot = `chart-references-${String(root)}px.png`
          await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
        }
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it.each(MODES)(
    "%s: the zero line stays whole beside a line a pixel row above or below it",
    TIMEOUT,
    async (_, how) => {
      // A plan one row over the zero line and a floor one row under it: each line's ground of
      // the surface covers its own row alone, so wherever the zero line paints its ink on the
      // same plot without a reference (all but where the series crosses it), it paints it beside
      // either line too, unfaded along the whole plot, in every mode.
      const { page, problems, close } = await open(how.root, how.forced === true)
      try {
        const [above, below, bare] = await Promise.all(
          ["nearabove", "nearbelow", "bare"].map((id) => drawn(page, id)),
        )
        const zeroRow = (chart: Drawn) =>
          rowOfPixels(page, { y: chart.zeroRow, left: chart.plot.left, right: chart.plot.right })
        const [muted = ""] = await pixelsOf(page, [(await probesOf(page)).muted ?? ""])
        const plain = await zeroRow(bare)
        const ink = plain.flatMap((pixel, x) => (pixel === muted ? [x] : []))
        expect(ink.length).toBeGreaterThan(plain.length * 0.9)
        for (const [chart, off] of [
          [above, -1],
          [below, 1],
        ] as const) {
          expect(chart.lines.map((line) => line.y - chart.zeroRow)).toEqual([off])
          const row = await zeroRow(chart)
          expect(
            ink.filter((x) => row[x] !== muted).map((x) => `${String(x)}: ${String(row[x])}`),
          ).toEqual([])
        }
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
