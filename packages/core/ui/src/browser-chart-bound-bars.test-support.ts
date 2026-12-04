import type { Browser } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * The page of bars at the edge of the width that takes a lower bound's arrow, which
 * `browser-chart-bound-bars.test.ts` paints in Chromium over the browser bundle, each chart on a
 * card's surface as wide as lays its bars out 10 px wide (one pixel under the arrow's 11 px) or
 * 11 px: one series with lower bounds above zero and below, two series grouped with lower bounds
 * in both, and stacks whose whole and incident bar are lower bounds. One series' bars start on a
 * quarter or an eighth of a pixel, across the pixels' edges as on a page; grouped bars of 11 px and
 * stacks start on whole pixels. What the suite reads from the page runs in the browser, so it stays
 * in the suite's own file.
 */

/** Each chart of the page: its id, its bars' width, and the card's width that lays them out so. */
export const BOUND_BARS = [
  { id: "one-10", bars: 10, card: 147 },
  { id: "one-11", bars: 11, card: 157 },
  { id: "two-10", bars: 10, card: 157 },
  { id: "two-11", bars: 11, card: 167 },
  { id: "stack-10", bars: 10, card: 157 },
  { id: "stack-11", bars: 11, card: 167 },
] as const

const PAGE_JS = `
import { BarChart, createElement as h, createRoot } from "./pulse-ui.js"

const CARDS = ${JSON.stringify(Object.fromEntries(BOUND_BARS.map((c) => [c.id, c.card])))}
const point = (i, values) => ({ key: "d" + i, label: String(i + 1), values })
const net = [{ key: "net", label: "Net change" }]
// Eight points: lower bounds above zero and below, -30 the axis' foot, beside exact bars.
const ONE = [{ atLeast: 30 }, { atLeast: -30 }, 12, { atLeast: 25 }, -8, { atLeast: -20 }, { atLeast: 6 }, { atLeast: -12 }]
  .map((net, i) => point(i, { net }))
const series = [{ key: "started", label: "Started" }, { key: "ended", label: "Ended" }]
// Four points of two series: lower bounds in both, above zero and below, beside exact bars.
const TWO = [
  [{ atLeast: 30 }, { atLeast: -30 }], [{ atLeast: -20 }, { atLeast: 25 }],
  [10, { atLeast: 30 }], [{ atLeast: -30 }, -10],
].map(([started, ended], i) => point(i, { started, ended }))
const parts = [
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "incidents", label: "Open incidents", kind: "incident" },
]
// Four stacks: wholes that are lower bounds by either part, incident bars that are, one below zero.
const STACKS = [
  [{ atLeast: 20 }, 10, { atLeast: 3 }], [15, { atLeast: 15 }, 2],
  [25, 5, { atLeast: -5 }], [10, { atLeast: 10 }, { atLeast: 30 }],
].map(([completed, cancelled, incidents], i) => point(i, { completed, cancelled, incidents }))
const chart = (id, props) => h("div", {
  id,
  style: { background: "var(--card)", padding: "8px", width: CARDS[id] + "px", boxSizing: "border-box" },
}, h(BarChart, { label: id, categoryLabel: "Day", ...props }))

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "24px", padding: "16px" } },
    chart("one-10", { series: net, points: ONE }),
    chart("one-11", { series: net, points: ONE }),
    chart("two-10", { series, points: TWO }),
    chart("two-11", { series, points: TWO }),
    chart("stack-10", { series: parts, points: STACKS, stack: { label: "Ended" } }),
    chart("stack-11", { series: parts, points: STACKS, stack: { label: "Ended" } }),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Bars at the arrow's width</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://chart-bound-bars.pulse-ui.test"
const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

/**
 * The page over the browser bundle in a fresh context, its root's attributes `root`, under forced
 * colours where `forced`: every file it asks for that the bundle lacks, and every error it throws,
 * land in `problems`. The viewport grows to hold the page, so a screenshot of it holds every chart.
 */
export async function openBoundBarsPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  { root, forced = false }: { root: string; forced?: boolean },
) {
  const context = await browser.newContext({ viewport: { width: 480, height: 900 } })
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
  await page.locator('#stack-11 [role="group"] svg').waitFor()
  await fitViewportToPage(page)
  return { page, problems, close: () => context.close() }
}
