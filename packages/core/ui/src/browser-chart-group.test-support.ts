import type { Browser } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"

/**
 * The page of small multiples that `browser-chart-group.test.ts` paints in Chromium over the
 * browser bundle, each group on a card's surface as a page's panel holds it, with probes of the
 * roles and the system's colours the marks must paint in, and how it opens in each mode: two
 * regions' orders in one group (a value below zero, a lower bound and an unknown day among them,
 * equal values on the second and the last day), the orders and their median time to ship as two
 * charts of two units, the regions side by side in two columns, a group of one chart beside the
 * same chart alone, the shipped orders beside a time to ship that lacks a day, a group of one
 * chart in two columns beside the chart alone as wide, legends of two lines, of one and none in a
 * group of two columns, and charts whose points change while they stay: a Next week button moves
 * a group's orders and time to new days at once and reorders the processes of a group of one,
 * each chart in its section, beside that chart alone with the new order. What the suite reads
 * from the page runs in the browser, so it stays in the suite's own file.
 */

const PAGE_JS = `
import {
  BarChart, ChartGroup, LineChart, SectionState, createElement as h, createRoot, useState,
} from "./pulse-ui.js"

const NORTH = [40, 30, 55, -10, 20, 35, 30]
const SOUTH = [130, 30, { atLeast: 90 }, null, 60, 45, 30]
const MEDIAN = [5400000, 2700000, null, 3600000, 1800000, 4500000, 3000000]
const days = (values, key) => values.map((value, i) => ({
  key: "d" + i, label: "Nov " + (20 + i), values: { [key]: value },
}))
const bars = (label, values) => h(BarChart, {
  label, categoryLabel: "Day", series: [{ key: "orders", label: "Orders" }],
  points: days(values, "orders"),
})
const median = h(LineChart, {
  label: "Median time to ship", categoryLabel: "Day", unit: "duration",
  series: [{ key: "median", label: "Median" }], points: days(MEDIAN, "median"),
})
const gap = (values, at) => at.map((i, n) => ({
  key: "d" + i, label: "Nov " + (20 + i), values: { median: values[n] },
}))
const two = (label, names) => h(BarChart, {
  label, categoryLabel: "Day",
  series: names.map((name, i) => ({ key: "s" + i, label: name })),
  points: NORTH.map((value, i) => ({
    key: "d" + i, label: "Nov " + (20 + i), values: { s0: Math.abs(value), s1: 10 },
  })),
})
const READ = { data: [] }
const section = (chart) => h(SectionState, { state: READ, onRetry: () => undefined }, () => chart)
const RANKED = [["Invoice", 30], ["Shipping", 20], ["Refund", 10]]
const RERANKED = [["Shipping", 40], ["Invoice", 20], ["Refund", 10]]
const top = (label, order) => h(BarChart, {
  label, categoryLabel: "Process", series: [{ key: "orders", label: "Orders" }],
  points: order.map(([key, orders]) => ({ key, label: key, values: { orders } })),
})
const week = (values, key, first) => values.map((value, i) => ({
  key: "d" + (first + i), label: "Nov " + (20 + first + i), values: { [key]: value },
}))
function Moving() {
  const [next, setNext] = useState(false)
  const first = next ? 7 : 0
  return h("div", null,
    h("button", { type: "button", onClick: () => setNext(true) }, "Next week"),
    h(ChartGroup, { label: "A week" },
      section(h(BarChart, {
        label: "Week orders", categoryLabel: "Day", series: [{ key: "orders", label: "Orders" }],
        points: week([40, 30, 55, 20, 35], "orders", first),
      })),
      section(h(LineChart, {
        label: "Week time", categoryLabel: "Day", unit: "duration",
        series: [{ key: "median", label: "Median" }],
        points: week([5400000, 2700000, 3600000, 1800000, 4500000], "median", first),
      }))),
    h(ChartGroup, { label: "Ranked" }, section(top("Top processes", next ? RERANKED : RANKED))))
}
const card = (id, width, child) =>
  h("div", { id, style: { width, background: "var(--card)", padding: "8px" } }, child)
const probe = (id, style) =>
  h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    card("regions", "480px", h(ChartGroup, { label: "Orders per region" },
      bars("North", NORTH), bars("South", SOUTH))),
    card("units", "480px", h(ChartGroup, { label: "Orders and their time" },
      bars("Orders", NORTH), median)),
    card("columns", "720px", h(ChartGroup, { label: "Side by side", columns: 2 },
      bars("East", NORTH), bars("West", SOUTH))),
    card("one", "480px", h(ChartGroup, { label: "One chart" }, bars("Grouped", NORTH))),
    card("alone", "480px", bars("Alone", NORTH)),
    card("gaps", "480px", h(ChartGroup, { label: "Days apart" },
      bars("Shipped", NORTH.slice(0, 5)),
      h(LineChart, {
        label: "Time to ship", categoryLabel: "Day", unit: "duration",
        series: [{ key: "median", label: "Median" }],
        points: gap([5400000, 2700000, 4500000, 3000000], [0, 1, 3, 4]),
      }))),
    card("lone", "720px", h(ChartGroup, { label: "One in two columns", columns: 2 },
      bars("Lone", NORTH))),
    card("wide", "720px", bars("Wide", NORTH)),
    card("legends", "720px", h(ChartGroup, { label: "Legends in a row", columns: 2 },
      two("Wrapped", ["Orders completed within the day", "Orders cancelled within the day"]),
      two("Both", ["Orders", "Returns"]),
      bars("Single", NORTH))),
    card("moving", "480px", h(Moving)),
    card("top-alone", "480px", top("Top alone", RERANKED)),
    probe("chart-1", { color: "var(--chart-1)" }),
    probe("muted", { color: "var(--muted-foreground)" }),
    probe("canvastext", { color: "CanvasText" }),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Small multiples</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://chart-group.pulse-ui.test"
const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

/**
 * The page over the browser bundle in a fresh context, its root's attributes `root`, under forced
 * colours where `forced`: every file it asks for that the bundle lacks, and every error it throws,
 * land in `problems`.
 */
export async function openGroupPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  root: string,
  forced = false,
) {
  const context = await browser.newContext({ viewport: { width: 800, height: 1000 } })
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
    return route.fulfill({ body, contentType: TYPES[file.slice(file.lastIndexOf(".") + 1)] })
  })
  await page.goto(`${ORIGIN}/`)
  await page.locator('#alone [role="group"] svg').waitFor()
  return { page, problems, close: () => context.close() }
}
