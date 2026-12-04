/// <reference types="node" />
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * Charts in a unit of the page's own as Chromium paints them over the browser bundle (pulse-ui.js
 * and its stylesheet, the Playwright pin CI installs), the way a Claude artifact sets them: in the
 * system's sans-serif font, no Geist loaded (DejaVu Sans on Linux), in each mode a chart keeps its
 * look in (light, dark, high contrast, forced colours), and once more in Geist and once in German.
 * In every one each value axis' label lies inside its gutter, each point axis' label inside the
 * chart and clear of its neighbour, the marks and the labels in their roles, and the axis, the
 * tooltip and the table write the same unit, a German axis over ten thousand grouped as its
 * table. Set PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every case there.
 */

const ORIGIN = "http://chart-units.pulse-ui.test"
const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS

/** Geist's latin subset, the face `fonts.css` would load, for the case that loads it. */
const GEIST = readFileSync(
  createRequire(import.meta.url).resolve(
    "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
  ),
)
const GEIST_FACE = `<style>@font-face { font-family: "Geist"; src: url(geist.woff2) format("woff2"); font-weight: 100 900; }</style>`

const PAGE_JS = `
import {
  BarChart, LineChart, LocaleProvider, MeterRows, createElement as h, createRoot, setFormatLocale,
} from "./pulse-ui.js"

const lang = document.documentElement.lang
if (lang === "de") setFormatLocale({ language: "de", locale: "de-DE" })
const EUR = { number: { style: "currency", currency: "EUR" } }
const SPEED = { number: { style: "unit", unit: "kilometer-per-hour", unitDisplay: "long" } }
const series = [{ key: "v", label: "Value" }]
const days = (values) =>
  values.map((v, i) => ({ key: "d" + i, label: "Nov " + (20 + i), values: { v } }))
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const month = Array.from({ length: 30 }, (_, i) => ({
  key: "m" + i, label: WEEK[i % 7] + " " + (i + 1), values: { v: i * 300 },
}))
const chart = (id, Chart, unit, points, style) =>
  h("div", { id, style }, h(Chart, { label: id, categoryLabel: "Day", unit, series, points }))
const probe = (id, color) => h("span", { id, style: { color } }, id)

createRoot(document.getElementById("root")).render(
  h(LocaleProvider, { locale: lang },
    h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
      chart("euros", BarChart, EUR, days([1250.5, -320, { atLeast: 980 }, null, 4200])),
      chart("shares", LineChart, "percent", days([12.5, 100, 37, 5, 64])),
      chart("durations", BarChart, "duration", days([5400000, 2700000, 1800000, null, 4500000])),
      chart("speeds", LineChart, SPEED, days([12.5, 40, 33, 18, 25])),
      chart("month", BarChart, "count", month, { width: "360px" }),
      chart("revenue", BarChart, EUR, days([5000, 12000, 8000])),
      h(MeterRows, { label: "regions", unit: EUR, total: 2500, rows: [
        { key: "north", label: "North", value: 1500 },
        { key: "south", label: "South", value: null },
      ] }),
      probe("ramp", "var(--chart-1)"),
      probe("muted", "var(--muted-foreground)"),
    ),
  ),
)
`

/** The charts with a value axis, and the labels each writes in English. */
const AXES: Readonly<Record<string, readonly string[]>> = {
  euros: ["-€2,000", "€0", "€2,000", "€4,000", "€6,000"],
  shares: ["0%", "50%", "100%"],
  durations: ["0", "30m 0s", "1h 0m", "1h 30m"],
  speeds: ["0 kilometers per hour", "20 kilometers per hour", "40 kilometers per hour"],
  month: ["0", "5k", "10k"],
  revenue: ["€0", "€5k", "€10k", "€15k"],
}

/** In German, an axis of counts and one of euros over ten thousand, grouped as the table is. */
const GERMAN_AXES: Readonly<Record<string, readonly string[]>> = {
  month: ["0", "5.000", "10.000"],
  revenue: ["0\u00a0€", "5.000\u00a0€", "10.000\u00a0€", "15.000\u00a0€"],
}

interface Case {
  root: string
  lang: "en" | "de"
  forced?: boolean
  geist?: boolean
}

/** Each case: the root's attributes, its language, forced colours and whether Geist loads. */
const CASES: readonly (readonly [string, Case])[] = [
  ["light", { root: ' data-theme="light"', lang: "en" }],
  ["dark", { root: ' data-theme="dark"', lang: "en" }],
  ["high contrast", { root: ' data-theme="light" data-cd-kontrast="hoch"', lang: "en" }],
  ["forced colours", { root: "", lang: "en", forced: true }],
  ["light in Geist", { root: ' data-theme="light"', lang: "en", geist: true }],
  ["light in German", { root: ' data-theme="light"', lang: "de" }],
]

const indexHtml = (how: Case) => `<!doctype html>
<html lang="${how.lang}"${how.root}>
  <head><meta charset="utf-8" /><title>Units</title><link rel="stylesheet" href="pulse-ui.css" />${how.geist ? GEIST_FACE : ""}</head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  woff2: "font/woff2",
}

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

async function open(how: Case) {
  const context = await browser.newContext({ viewport: { width: 720, height: 1400 } })
  const page = await context.newPage()
  if (how.forced) await page.emulateMedia({ forcedColors: "active" })
  const problems: string[] = []
  page.on("pageerror", (error) => problems.push(error.message))
  const files: Record<string, string | Buffer> = {
    ...bundle.files,
    "index.html": indexHtml(how),
    "page.js": PAGE_JS,
    "geist.woff2": GEIST,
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
  await page.locator('#month [role="group"] svg').waitFor()
  await page.evaluate(() => document.fonts.ready)
  return { page, problems, close: () => context.close() }
}

/** Where a chart paints its labels, in px from its drawing's left edge, and its plot's left. */
const axesOf = (page: Page, id: string) =>
  page.evaluate((chartId) => {
    const chart = document.getElementById(chartId)
    const svg = chart?.querySelector('[role="group"] > svg')
    const grid = chart?.querySelector('[data-slot="chart-value-axis"] line')
    if (!svg || !grid) throw new Error(`${chartId} draws no plot`)
    const box = svg.getBoundingClientRect()
    const boxes = (slot: string) =>
      [...svg.querySelectorAll(`[data-slot="${slot}"] text`)].map((text) => {
        const at = text.getBoundingClientRect()
        return { text: text.textContent, left: at.left - box.left, right: at.right - box.left }
      })
    return {
      width: box.width,
      plot: grid.getBoundingClientRect().left - box.left,
      values: boxes("chart-value-axis"),
      points: boxes("chart-point-axis"),
    }
  }, id)

/** The colours the euro chart paints in: its bars, its labels, and the roles they take. */
const colours = (page: Page) =>
  page.evaluate(() => {
    const paint = (selector: string, property: "fill" | "color") =>
      [...document.querySelectorAll(selector)].map((node) => getComputedStyle(node)[property])
    return {
      bars: paint('#euros [data-slot="chart-mark"]', "fill"),
      labels: paint('#euros [data-slot="chart-value-axis"] text', "fill"),
      ramp: paint("#ramp", "color")[0],
      muted: paint("#muted", "color")[0],
      fonts: [...document.fonts].map((face) => `${face.family} ${face.status}`),
    }
  })

type Drawn = Awaited<ReturnType<typeof axesOf>>

/** The px a label runs past its room, each in words: none for a chart that keeps them in. */
function overruns(id: string, drawn: Drawn): string[] {
  const past = (text: string | null, where: string, px: number) =>
    px > 0
      ? [`${id}: "${String(text)}" ${String(Math.round(px * 100) / 100)} px past ${where}`]
      : []
  const values = drawn.values.flatMap((label) => [
    ...past(label.text, "the chart's left", -label.left),
    ...past(label.text, "the gutter", label.right - drawn.plot),
  ])
  const points = drawn.points.flatMap((label, i) => [
    ...past(label.text, "the chart's left", -label.left),
    ...past(label.text, "the chart's right", label.right - drawn.width),
    ...past(label.text, "its neighbour", label.right - (drawn.points[i + 1]?.left ?? Infinity)),
  ])
  return [...values, ...points]
}

describe("a chart's unit and its labels, painted in every mode", () => {
  it.each(CASES)("%s: every label inside its gutter", TIMEOUT, async (mode, how) => {
    const { page, problems, close } = await open(how)
    try {
      const drawn = await Promise.all(Object.keys(AXES).map((id) => axesOf(page, id)))
      // Every label in its room first, so a label that runs over names itself in every case.
      expect(drawn.flatMap((axes, i) => overruns(Object.keys(AXES)[i] ?? "", axes))).toEqual([])
      expect(drawn.every((axes) => axes.points.length > 0)).toBe(true)
      const labels = Object.keys(AXES).map((id, i) => [id, drawn[i]?.values.map((l) => l.text)])
      expect(Object.fromEntries(labels)).toMatchObject(how.lang === "en" ? AXES : GERMAN_AXES)
      const painted = await colours(page)
      expect(painted.fonts).toEqual(how.geist ? ["Geist loaded"] : [])
      // 1250.5, -320, the bound 980 and 4200: the unknown day draws nothing.
      expect(painted.bars).toEqual(Array.from({ length: 4 }, () => painted.ramp))
      expect(new Set(painted.labels)).toEqual(new Set([painted.muted]))
      if (SHOTS) {
        await fitViewportToPage(page)
        const shot = `chart-units-${mode.replace(/\s+/g, "-")}.png`
        await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
      }
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })

  it(
    "writes the same figure on the axis' unit, in the tooltip and in the table",
    TIMEOUT,
    async () => {
      const { page, problems, close } = await open({ root: ' data-theme="light"', lang: "en" })
      try {
        const euros = page.locator("#euros")
        await euros.getByRole("group", { name: "euros" }).focus()
        await expect
          .poll(() => euros.locator('[data-slot="chart-tooltip"]').textContent())
          .toContain("€4,200.00")
        const cells = await euros.locator('[data-slot="chart-table"] td').allTextContents()
        expect(cells).toEqual([
          "€1,250.50",
          "-€320.00",
          "at least €980.00",
          "no value",
          "€4,200.00",
        ])
        const meter = await page.locator('[data-slot="meter-row"] .sr-only').allTextContents()
        expect(meter).toEqual(["€1,500.00", "no value"])
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )
})
