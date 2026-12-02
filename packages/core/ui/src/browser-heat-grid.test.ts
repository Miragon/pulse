/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import {
  cellsOf,
  hatchOf,
  lineColours,
  openHeatPage,
  probesOf,
  rowFramesOf,
} from "./browser-heat-grid.test-support.js"

/**
 * A HeatGrid as Chromium paints it over the browser bundle (pulse-ui.js and its stylesheet), in
 * each mode a chart keeps its look in: light, dark, high contrast (`data-cd-kontrast`) and forced
 * colours. Outside forced colours each cell paints its band's role (`--chart-1` to `--chart-5`,
 * a grid of incidents `--chart-danger-1` to `--chart-danger-5`), the five steps apart from each
 * other and from the card, its edge the border role (high contrast's strong edge there), an
 * unknown cell hatched in the muted foreground, never a band. Under forced colours, where the
 * browser leaves the drawing's colours alone, a cell is the system's canvas inside a CanvasText
 * edge and its band a CanvasText mark that fills it from its foot (none, half, whole for the three
 * bands drawn), the hatch CanvasText, the active cell's ring Highlight. A year of 53 weeks stays
 * inside 360 px, and a year of 365 days draws each day under a pixel wide, edge to edge inside a
 * frame per row, never an empty plot. Under a brand's --danger and a host's card the red bands
 * follow both. The page and its reads: `browser-heat-grid.test-support.ts`. Set
 * PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every mode there.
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

/** The pixel Chromium paints at a point of the page, as `r,g,b`. */
async function pixelAt(page: Page, x: number, y: number): Promise<string> {
  const clip = { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 }
  const png = (await page.screenshot({ clip })).toString("base64")
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
  }, png)
}

/** A computed colour as the pixel `r,g,b` a canvas paints it in. */
const paint = (page: Page, colour = "") =>
  page.evaluate((css) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
  }, colour)

/** How far apart two painted pixels (`r,g,b`) are, by their channels. */
const apart = (a: string, b: string) => {
  const [x, y] = [a.split(",").map(Number), b.split(",").map(Number)]
  return Math.hypot(...x.map((c, i) => c - (y[i] ?? 0)))
}

type Probes = Awaited<ReturnType<typeof probesOf>>
type Cell = Awaited<ReturnType<typeof cellsOf>>[number]
const known = (cells: readonly Cell[]) => cells.filter((cell) => cell.band !== "unknown")
const BANDS = ["5", "5", "1", "3", "unknown", "1", "3", "unknown", "5", "3", "1", "5"]

/**
 * The colours a cell of `band` must paint in: its fill and edge, its mark's fill, and the ink a
 * quarter of its width in at its middle's height, clear of a lower bound's arrow in its middle
 * (under forced colours the mark's CanvasText where it fills half the cell or more).
 */
function expected(probes: Probes, prefix: string, cell: Cell, forced: boolean) {
  if (!forced) {
    const fill = probes[`${prefix}${String(cell.band)}`]
    return { fill, stroke: probes.border, mark: "none", ink: fill }
  }
  const ink = cell.share >= 0.5 ? probes.canvastext : probes.canvas
  return { fill: probes.canvas, stroke: probes.canvastext, mark: probes.canvastext, ink }
}

/** Each cell of the grid `id` paints its band, its edge, its mark and its hatch as it must. */
async function expectBands(page: Page, id: string, prefix: string, forced: boolean) {
  const probes = await probesOf(page)
  const cells = await cellsOf(page, id)
  expect(cells.map((cell) => cell.band).slice(0, 12), id).toEqual(BANDS)
  for (const cell of known(cells)) {
    const want = expected(probes, prefix, cell, forced)
    const name = `${id} ${String(cell.band)}`
    expect([cell.fill, cell.stroke], name).toEqual([want.fill, want.stroke])
    if (cell.mark !== null) expect(cell.mark, name).toBe(want.mark)
    const x = cell.left + (cell.right - cell.left) / 4
    const y = (cell.top + cell.bottom) / 2 + 1
    expect(await pixelAt(page, x, y), name).toBe(await paint(page, want.ink))
  }
  for (const cell of cells) if (cell.band === "unknown") expect(cell.fill).toMatch(/^url\(/)
  expect((await hatchOf(page, id)).stroke).toBe(forced ? probes.canvastext : probes.muted)
  // The mark fills a band's cell from its foot: none for the lowest, half, the whole.
  expect(new Map(known(cells).map((cell) => [cell.band, cell.share]))).toEqual(
    new Map([
      ["5", 0],
      ["1", 1],
      ["3", 0.5],
    ]),
  )
}

/** An unknown cell shows its hatch and the surface inside it, never one flat fill. */
async function expectHatched(page: Page) {
  const unknown = (await cellsOf(page, "blue")).find((cell) => cell.band === "unknown")
  if (!unknown) throw new Error("no unknown cell")
  const inside = new Set<string>()
  for (let x = Math.ceil(unknown.left) + 2; x < unknown.right - 2; x += 1) {
    inside.add(await pixelAt(page, x, unknown.top + 3))
  }
  expect(inside.size).toBeGreaterThanOrEqual(2)
}

/**
 * A year of 365 days at 360 px: every cell drawn, each row a strip of its bands inside a frame,
 * never the page's ground where the cells are; under forced colours the marks and the canvas.
 */
async function expectDense(page: Page, forced: boolean) {
  const probes = await probesOf(page)
  const cells = await cellsOf(page, "days")
  expect(cells).toHaveLength(2 * 365)
  for (const cell of cells) expect(cell.right - cell.left, "a day").toBeGreaterThan(0.5)
  expect(await rowFramesOf(page, "days")).toBe(2)
  const row = cells.slice(0, 365)
  const [first] = row
  if (!first) throw new Error("no cell")
  // Three quarters down a cell, inside the marks of the bands 1 and 3 under forced colours.
  const y = first.top + (first.bottom - first.top) * 0.75
  const left = Math.min(...row.map((cell) => cell.left)) + 2
  const right = Math.max(...row.map((cell) => cell.right)) - 2
  const line = await lineColours(page, { left, right, y })
  const share = (colour: string) => line.filter((pixel) => pixel === colour).length / line.length
  if (forced) {
    // Cells under a pixel wide blend at their edges: a pixel nearer CanvasText is a mark's.
    const [ink, canvas] = [await paint(page, probes.canvastext), await paint(page, probes.canvas)]
    const marks = line.filter((pixel) => apart(pixel, ink) < apart(pixel, canvas)).length
    expect(marks / line.length, "marks").toBeGreaterThan(0.1)
    expect(marks / line.length, "canvas").toBeLessThan(0.9)
  } else {
    expect(share(await pixelAt(page, 4, y)), "the page's ground").toBeLessThan(0.05)
    expect(new Set(line).size, "bands").toBeGreaterThanOrEqual(3)
  }
}

/** The keys ring the cell they reach and show its figure; the legend names each band. */
async function expectKeys(page: Page, forced: boolean) {
  const probes = await probesOf(page)
  await page.getByRole("group", { name: "blue" }).focus()
  await page.keyboard.press("ArrowRight")
  const ring = page.locator('#blue [data-slot="heat-active"]')
  expect(await ring.evaluate((rect) => getComputedStyle(rect).stroke)).toBe(
    forced ? probes.highlight : probes.muted,
  )
  expect(await page.locator('#blue [data-slot="chart-tooltip"]').textContent()).toBe("Mon36:00")
  const legend = await page.locator('#blue [data-slot="chart-legend"]').textContent()
  expect(legend).toBe(`0–45–9≥${NBSP}10Unknown`)
}

describe("a heat grid, painted in every mode", () => {
  it.each(MODES)(
    "%s: each cell in its band, an unknown one hatched",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openHeatPage({ browser, bundle }, how.root, forced)
      try {
        await expectBands(page, "blue", "chart-", forced)
        await expectBands(page, "red", "chart-danger-", forced)
        await expectHatched(page)
        if (!forced) {
          // The steps paint apart from each other and from the card, in either ramp.
          const probes = await probesOf(page)
          for (const prefix of ["chart-", "chart-danger-"]) {
            const steps = [1, 2, 3, 4, 5].map((step) => probes[`${prefix}${String(step)}`])
            expect(new Set([...steps, probes.card]).size, prefix).toBe(6)
          }
        }
        // A year in weeks stays inside 360 px.
        const year = await cellsOf(page, "year")
        const box = await hatchOf(page, "year")
        expect(year).toHaveLength(7 * 53)
        expect(box.width).toBeLessThanOrEqual(360)
        expect(Math.max(...year.map((cell) => cell.right))).toBeLessThanOrEqual(box.right)
        await expectDense(page, forced)
        await expectKeys(page, forced)
        const shot = `heat-grid-${mode.replace(/\s+/g, "-")}.png`
        if (SHOTS) await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )
})

describe("a heat grid's red bands under a brand", () => {
  it("follow the page's --danger and its card", TIMEOUT, async () => {
    const brand = "--danger: rgb(122, 0, 255); --card: rgb(250, 240, 230)"
    const root = ` data-theme="light" style="${brand}"`
    const { page, problems, close } = await openHeatPage({ browser, bundle }, root)
    try {
      const probes = await probesOf(page)
      expect(probes["chart-danger-1"]).toBe("rgb(122, 0, 255)")
      const mixed = await page.evaluate(() => {
        const span = document.body.appendChild(document.createElement("span"))
        span.style.color = "color-mix(in srgb, rgb(122, 0, 255) 10%, rgb(250, 240, 230))"
        const { color } = getComputedStyle(span)
        span.remove()
        return color
      })
      expect(probes["chart-danger-5"]).toBe(mixed)
      const cells = await cellsOf(page, "red")
      expect(cells.find((cell) => cell.band === "1")?.fill).toBe("rgb(122, 0, 255)")
      expect(cells.find((cell) => cell.band === "5")?.fill).toBe(mixed)
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })
})
