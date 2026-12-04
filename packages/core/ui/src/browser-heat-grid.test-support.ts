import type { Browser, Page } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * The page of heat grids that `browser-heat-grid.test.ts` paints in Chromium over the browser
 * bundle, and what the suite reads from it: each cell's band and the colours Chromium computes
 * for its fill, its edge and its forced colours' mark, the hatch, the legend, the colours a row
 * of dense cells paints, and probes of the roles and the system's colours the cells must paint in.
 */

const PAGE_JS = `
import { HeatGrid, createElement as h, createRoot } from "./pulse-ui.js"

const columns = ["0:00", "6:00", "12:00", "18:00"].map((label, i) => ({ key: "q" + i, label }))
const rows = [
  { key: "mon", label: "Mon", values: { q0: 0, q1: 3, q2: 12, q3: 7 } },
  { key: "tue", label: "Tue", values: { q0: null, q1: { atLeast: 12 }, q2: 9 } },
  { key: "wed", label: "Wed", values: { q0: 1, q1: 5, q2: 10, q3: 4 } },
  { key: "thu", label: "Thu", values: { q0: 2, q1: 6, q2: 11, q3: 8 } },
]
const weeks = Array.from({ length: 53 }, (_, i) => ({ key: "w" + i, label: "W" + (i + 1) }))
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, d) => ({
  key: label, label, values: Object.fromEntries(weeks.map((w, i) => [w.key, (i * 7 + d) % 23])),
}))
const daysOfYear = Array.from({ length: 365 }, (_, i) => ({ key: "d" + i, label: String(i + 1) }))
const kinds = ["Orders", "Refunds"].map((label, k) => ({
  key: label, label, values: Object.fromEntries(daysOfYear.map((d, i) => [d.key, (i * (k * 4 + 1)) % 13])),
}))
const grid = (id, props, style) =>
  h("div", { id, style }, h(HeatGrid, { label: id, categoryLabel: "Day", ...props }))
const probe = (id, style) =>
  h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)
const steps = [1, 2, 3, 4, 5]

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    grid("blue", { columns, rows }, { width: "480px" }),
    grid("red", { columns, rows, kind: "incident" }, { width: "480px" }),
    grid("year", { columns: weeks, rows: days }, { width: "360px" }),
    grid("days", { columns: daysOfYear, rows: kinds }, { width: "360px" }),
    ...steps.map((s) => probe("chart-" + s, { color: "var(--chart-" + s + ")" })),
    ...steps.map((s) => probe("chart-danger-" + s, { color: "var(--chart-danger-" + s + ")" })),
    probe("card", { color: "var(--card)" }),
    probe("border", { color: "var(--border)" }),
    probe("muted", { color: "var(--muted-foreground)" }),
    probe("canvas", { color: "Canvas" }),
    probe("canvastext", { color: "CanvasText" }),
    probe("highlight", { color: "Highlight" }),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Heat grid</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://heat-grid.pulse-ui.test"
const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

/**
 * A page of the heat cells: its script, the element whose drawing says it rendered, the
 * viewport's width, and whether it takes touch. The heat grids' by default;
 * `browser-heat-calendar.test.ts` brings its own.
 */
export interface HeatPage {
  js: string
  ready: string
  width: number
  touch?: boolean
}

const HEAT_GRIDS: HeatPage = { js: PAGE_JS, ready: '#year [role="group"] svg', width: 720 }

/**
 * The page over the browser bundle in a fresh context, its root's attributes `root`, under forced
 * colours where `forced`: every file it asks for that the bundle lacks, and every error it throws,
 * land in `problems`.
 */
export async function openHeatPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  root: string,
  forced = false,
  heat: HeatPage = HEAT_GRIDS,
) {
  const viewport = { width: heat.width, height: 1400 }
  const context = await browser.newContext({ viewport, hasTouch: heat.touch === true })
  const page = await context.newPage()
  if (forced) await page.emulateMedia({ forcedColors: "active" })
  const problems: string[] = []
  page.on("pageerror", (error) => problems.push(error.message))
  const files: Record<string, string> = {
    ...bundle.files,
    "index.html": indexHtml(root),
    "page.js": heat.js,
  }
  await page.route("**/*", (route) => {
    const file = new URL(route.request().url()).pathname.slice(1) || "index.html"
    const body = files[file]
    if (body === undefined) {
      problems.push(`requested ${file}`)
      return route.abort()
    }
    return route.fulfill({ body, contentType: TYPES[file.slice(file.lastIndexOf(".") + 1)] })
  })
  await page.goto(`${ORIGIN}/`)
  await page.locator(heat.ready).waitFor()
  await fitViewportToPage(page)
  return { page, problems, close: () => context.close() }
}

/** The colour each probe paints its text in, by its id: the roles and the system's colours. */
export const probesOf = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("main > span")].map((span) => [
        span.id,
        getComputedStyle(span).color,
      ]),
    ),
  )

/** What each cell of a grid paints, as Chromium computes it, in reading order. */
export const cellsOf = (page: Page, id: string) =>
  page.evaluate((gridId) => {
    /** A cell's box: its own rect, or its band's rect where it carries a mark too. */
    const boxOf = (cell: Element) =>
      (cell.tagName === "rect" ? cell : cell.querySelector("rect")) ?? cell
    /** The forced colours' mark: its computed fill and how much of the box it fills. */
    const markOf = (cell: Element, box: Element) => {
      const mark = cell.querySelector('[data-slot="heat-mark"]')
      if (!mark) return { mark: null, share: 0 }
      const share = Number(mark.getAttribute("height")) / Number(box.getAttribute("height"))
      return { mark: getComputedStyle(mark).fill, share }
    }
    const cells = document.querySelectorAll(`#${gridId} [role="group"] [data-slot="heat-cell"]`)
    return [...cells].map((cell) => {
      const box = boxOf(cell)
      const { fill, stroke } = getComputedStyle(box)
      const { left, right, top, bottom } = box.getBoundingClientRect()
      const band = cell.getAttribute("data-band")
      return { band, fill, stroke, ...markOf(cell, box), left, right, top, bottom }
    })
  }, id)

/** The hatch's line as Chromium computes it, and the grid's drawing's box. */
export const hatchOf = (page: Page, id: string) =>
  page.evaluate((gridId) => {
    const line = document.querySelector(`#${gridId} [role="group"] pattern line`)
    const svg = document.querySelector(`#${gridId} [role="group"] > svg`)
    return {
      stroke: line ? getComputedStyle(line).stroke : "",
      width: svg?.getBoundingClientRect().width ?? 0,
      right: svg?.getBoundingClientRect().right ?? 0,
    }
  }, id)

/** The frames a grid draws around its rows of dense cells, as many as it has such rows. */
export const rowFramesOf = (page: Page, id: string) =>
  page.locator(`#${id} [role="group"] [data-slot="heat-row-frame"]`).count()

/**
 * The colours Chromium paints along one line of the page, `y`, from `left` to `right`: a single
 * screenshot of it, read back pixel by pixel through a canvas, each colour as `r,g,b`.
 */
export async function lineColours(
  page: Page,
  { left, right, y }: { left: number; right: number; y: number },
): Promise<string[]> {
  const clip = { x: Math.ceil(left), y: Math.floor(y), width: Math.floor(right - left), height: 1 }
  const png = (await page.screenshot({ clip })).toString("base64")
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.canvas.width = image.width
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, image.width, 1).data
    return Array.from({ length: image.width }, (_, i) =>
      [...pixels.slice(i * 4, i * 4 + 3)].join(","),
    )
  }, png)
}
