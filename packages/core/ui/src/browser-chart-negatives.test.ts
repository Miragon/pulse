/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"

/**
 * A value below zero as Chromium paints it over the browser bundle (pulse-ui.js and its
 * stylesheet, the Playwright pin CI installs), in each mode a chart keeps its look in: light,
 * dark, high contrast (`data-cd-kontrast`) and forced colours. In every one a bar below zero
 * hangs from the zero line in its series' own colour, the zero line paints in its role one pixel
 * wide (the muted foreground, CanvasText under forced colours, where the probes repaint alike), a
 * sparkline that falls below zero draws its zero line, and the line chart's crosshair leaves the
 * zero line's row to it. Set PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot
 * of every mode there.
 */

const ORIGIN = "http://chart-negatives.pulse-ui.test"
const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS

/** Net change per day: above zero, below it, unknown, and a lower bound of a negative value. */
const VALUES = [40, -25, 12, null, { atLeast: -10 }, -5, 30]

const PAGE_JS = `
import { BarChart, LineChart, Sparkline, createElement as h, createRoot } from "./pulse-ui.js"

const values = ${JSON.stringify(VALUES)}
const points = values.map((net, i) => ({ key: "d" + i, label: "Nov " + (20 + i), values: { net } }))
const series = [{ key: "net", label: "Net change" }]
const line = points.map((p) => ({ key: p.key, label: p.label, value: p.values.net }))
const probe = (id, color) => h("span", { id, style: { color } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    h("div", { id: "bars" }, h(BarChart, { label: "bars", categoryLabel: "Day", series, points })),
    h("div", { id: "lines" }, h(LineChart, { label: "lines", categoryLabel: "Day", series, points })),
    h("div", { id: "spark" }, h(Sparkline, { label: "spark", categoryLabel: "Day", points: line })),
    probe("ramp", "var(--chart-1)"),
    probe("muted", "var(--muted-foreground)"),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Below zero</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

/** Each mode: the root's attributes, and whether the page runs under forced colours. */
const MODES: readonly (readonly [string, { root: string; forced?: boolean }])[] = [
  ["light", { root: ' data-theme="light"' }],
  ["dark", { root: ' data-theme="dark"' }],
  ["high contrast", { root: ' data-theme="light" data-cd-kontrast="hoch"' }],
  ["forced colours", { root: "", forced: true }],
]

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

async function open(root: string, forced: boolean) {
  const context = await browser.newContext({ viewport: { width: 720, height: 900 } })
  const page = await context.newPage()
  if (forced) await page.emulateMedia({ forcedColors: "active" })
  const problems: string[] = []
  page.on("pageerror", (error) => problems.push(error.message))
  const files: Record<string, string> = {
    ...bundle.files,
    "index.html": indexHtml(root),
    "page.js": PAGE_JS,
  }
  await page.route("**/*", (route) => {
    const file = new URL(route.request().url()).pathname.slice(1) || "index.html"
    const body = files[file]
    if (body === undefined) {
      problems.push(`requested ${file}`)
      return route.abort()
    }
    return route.fulfill({ body, contentType: TYPES[file.split(".").pop() ?? ""] })
  })
  await page.goto(`${ORIGIN}/`)
  await page.locator('[data-slot="sparkline"] svg').waitFor()
  return { page, problems, close: () => context.close() }
}

/** What the bar chart paints: its zero line, its bars' boxes and fills, the roles they take. */
const barChart = (page: Page) =>
  page.evaluate(() => {
    const axis = [...document.querySelectorAll('#bars [data-slot="chart-value-axis"] > g')]
    const zero = axis
      .find((g) => g.querySelector("text")?.textContent === "0")
      ?.querySelector("line")
    if (!zero) throw new Error("the bar chart has no zero line")
    const style = getComputedStyle(zero)
    const color = (id: string) => getComputedStyle(document.getElementById(id) as Element).color
    return {
      zero: { y: zero.getBoundingClientRect().top, stroke: style.stroke, width: style.strokeWidth },
      ticks: axis.map((g) => g.querySelector("text")?.textContent),
      bars: [...document.querySelectorAll('#bars [data-slot="chart-mark"]')].map((bar) => {
        const box = bar.getBoundingClientRect()
        return { top: box.top, bottom: box.bottom, fill: getComputedStyle(bar).fill }
      }),
      ramp: color("ramp"),
      muted: color("muted"),
    }
  })

/** What paints at the crosshair's x around the line chart's zero line, by its row. */
const crossing = (page: Page) =>
  page.evaluate(() => {
    const crosshair = document.querySelector('#lines [data-slot="chart-crosshair"]')
    const axis = [...document.querySelectorAll('#lines [data-slot="chart-value-axis"] > g')]
    const zero = axis
      .find((g) => g.querySelector("text")?.textContent === "0")
      ?.querySelector("line")
    if (!crosshair || !zero) throw new Error("no crosshair, or no zero line")
    const x = crosshair.getBoundingClientRect().left
    const y = zero.getBoundingClientRect().top
    const hits = (dy: number) => {
      const at = document.elementsFromPoint(x, y + dy)
      return [at.includes(crosshair), at.includes(zero)]
    }
    return { on: hits(0), gap: [hits(-1.5), hits(1.5)], beyond: [hits(-4), hits(4)] }
  })

describe("a value below zero, painted in every mode", () => {
  it.each(MODES)("%s: hangs from the zero line in its own colour", TIMEOUT, async (mode, how) => {
    const { page, problems, close } = await open(how.root, how.forced === true)
    try {
      const drawn = await barChart(page)
      expect(drawn.ticks).toEqual(["-50", "0", "50"])
      // 40, -25, 12, the bound -10, -5, 30: the unknown day draws nothing.
      expect(drawn.bars).toHaveLength(6)
      const below = [1, 3, 4]
      drawn.bars.forEach((bar, i) => {
        if (below.includes(i)) expect(bar.top, `${mode} ${String(i)}`).toBeGreaterThan(drawn.zero.y)
        else expect(bar.bottom, `${mode} ${String(i)}`).toBeLessThan(drawn.zero.y)
        expect(bar.fill, `${mode} ${String(i)}`).toBe(drawn.ramp)
      })
      // The muted foreground; under forced colours the probe and the zero line are CanvasText.
      expect(drawn.zero).toMatchObject({ stroke: drawn.muted, width: "1px" })
      await page.getByRole("group", { name: "lines" }).focus()
      // The zero line reads unbroken; the crosshair keeps 2 px of the surface either side.
      expect(await crossing(page)).toEqual({
        on: [false, true],
        gap: [
          [false, false],
          [false, false],
        ],
        beyond: [
          [true, false],
          [true, false],
        ],
      })
      const sparkZero = page.locator('[data-slot="sparkline"] line')
      expect(await sparkZero.evaluate((line) => getComputedStyle(line).stroke)).toBe(drawn.muted)
      if (SHOTS) {
        const shot = `chart-negatives-${mode.replace(/\s+/g, "-")}.png`
        await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
      }
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })
})
