/// <reference types="node" />
import { type Browser, chromium } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import {
  type ChartSeries,
  chartSkeletonHeight,
  type ChartSkeletonOptions,
  heatGridSkeletonHeight,
} from "./index.js"

/**
 * `chartSkeletonHeight` is the room a chart takes once it draws, measured where it is laid out:
 * a page over the browser bundle (pulse-ui.js and its stylesheet) in Chromium, the Playwright pin
 * CI installs, with a bar chart of one series, one of two and a line chart of a plot's own height;
 * `heatGridSkeletonHeight` likewise for a heat grid of a week's seven days, 360 px wide, and with
 * `{ rows: 7 }` for a calendar of a year, 360 px wide, its weeks scrolling. A section's skeleton
 * that holds it keeps the page from jumping when the chart arrives.
 */

const ORIGIN = "http://chart-room.pulse-ui.test"
const TIMEOUT = { timeout: 60_000 }

const ONE: readonly ChartSeries[] = [{ key: "started", label: "Started" }]
const TWO: readonly ChartSeries[] = [...ONE, { key: "ended", label: "Ended" }]

/** Each chart of the page, by its id, with what its room is computed from: the page's series. */
const CHARTS: Readonly<Record<string, ChartSkeletonOptions>> = {
  one: { series: ONE },
  two: { series: TWO },
  line: { series: TWO, height: 96 },
}

const PAGE_JS = `
import { BarChart, HeatCalendar, HeatGrid, LineChart, createElement as h, createRoot } from "./pulse-ui.js"

const points = Array.from({ length: 7 }, (_, i) => ({
  key: "d" + i, label: "Nov " + (20 + i), values: { started: i * 3, ended: 7 - i },
}))
const one = ${JSON.stringify(ONE)}
const two = ${JSON.stringify(TWO)}
const chart = (id, Chart, props) =>
  h("div", { id }, h(Chart, { label: id, categoryLabel: "Day", points, ...props }))
const hours = Array.from({ length: 24 }, (_, i) => ({ key: "h" + i, label: i + ":00" }))
const year = Array.from({ length: 365 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), value: (i * 5) % 17,
}))
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, d) => ({
  key: label, label, values: Object.fromEntries(hours.map((hour, i) => [hour.key, (i + d) % 9])),
}))

createRoot(document.getElementById("root")).render(
  h("main", null,
    chart("one", BarChart, { series: one }),
    chart("two", BarChart, { series: two }),
    chart("line", LineChart, { series: two, height: 96 }),
    h("div", { id: "heat", style: { width: "360px" } },
      h(HeatGrid, { label: "heat", categoryLabel: "Day", columns: hours, rows: days })),
    h("div", { id: "calendar", style: { width: "360px" } },
      h(HeatCalendar, { label: "calendar", days: year })),
  ),
)
`

const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Charts</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

describe("a chart's room", () => {
  it("is what each chart takes once drawn, to the next whole pixel", TIMEOUT, async () => {
    const context = await browser.newContext({ viewport: { width: 720, height: 900 } })
    const page = await context.newPage()
    const problems: string[] = []
    page.on("pageerror", (error) => problems.push(error.message))
    const files: Record<string, string> = {
      ...bundle.files,
      "index.html": INDEX_HTML,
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
    await page.getByRole("group", { name: "line" }).locator("svg").waitFor()
    await page.getByRole("group", { name: "heat" }).locator("svg").waitFor()
    await page.getByRole("group", { name: "calendar" }).locator("svg").waitFor()
    for (const [id, options] of Object.entries(CHARTS)) {
      const drawn = await page
        .locator(`#${id} > [data-slot$="-chart"]`)
        .evaluate((chart) => chart.getBoundingClientRect().height)
      const room = chartSkeletonHeight(options)
      expect(drawn, id).toBeGreaterThan(room - 1)
      expect(drawn, id).toBeLessThanOrEqual(room)
    }
    const heat = await page
      .locator('#heat > [data-slot="heat-grid"]')
      .evaluate((grid) => grid.getBoundingClientRect().height)
    const heatRoom = heatGridSkeletonHeight({ rows: 7 })
    expect(heat, "heat").toBeGreaterThan(heatRoom - 1)
    expect(heat, "heat").toBeLessThanOrEqual(heatRoom)
    const calendar = await page
      .locator('#calendar > [data-slot="heat-calendar"]')
      .evaluate((year) => year.getBoundingClientRect().height)
    expect(calendar, "calendar").toBeGreaterThan(heatRoom - 1)
    expect(calendar, "calendar").toBeLessThanOrEqual(heatRoom)
    expect(problems).toEqual([])
    await context.close()
  })
})
