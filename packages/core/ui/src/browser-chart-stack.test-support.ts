import type { Browser } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"

/**
 * The page of stacked bar charts that `browser-chart-stack.test.ts` paints in Chromium over the
 * browser bundle, each on a card's surface as a page's panel holds it, with probes of the roles
 * and the system's colours the marks must paint in, and how it opens in each mode: a week with a
 * target, a month of days and 150 days without incidents in 360 px (stacks that touch, no whole
 * passing the first part of the point before it), equal wholes of one part or two at a target,
 * and a year and 90 days in 360 px. What the suite reads from the page runs in the
 * browser, so it stays in the suite's own file.
 */

const PAGE_JS = `
import { BarChart, createElement as h, createRoot } from "./pulse-ui.js"

const series = [
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "incidents", label: "Open incidents", kind: "incident" },
]
const DAYS = [
  [60, 50, 2], [80, 30, 0], [{ atLeast: 40 }, 45, 1], [70, null, 3], [55, 65, 0], [90, 20, 4],
]
const points = DAYS.map(([completed, cancelled, incidents], i) => ({
  key: "d" + i, label: "Nov " + (20 + i), values: { completed, cancelled, incidents },
}))
const days = (n) => Array.from({ length: n }, (_, i) => ({
  key: "m" + i, label: "Day " + (i + 1),
  values: { completed: 20 + (i % 7) * 9, cancelled: 10 + (i % 5) * 6, incidents: i % 4 },
}))
const EQUAL = [[1000, 0, 0], [999, 1, 1], [995, 5, 0], [990, 10, 2]]
const equal = EQUAL.map(([completed, cancelled, incidents], i) => ({
  key: "e" + i, label: "Dec " + (i + 1), values: { completed, cancelled, incidents },
}))
const chart = (id, props, width) =>
  h("div", { id, style: { width, background: "var(--card)", padding: "8px" } },
    h(BarChart, { label: id, categoryLabel: "Day", series, stack: { label: "Ended" }, ...props }))
const probe = (id, style) =>
  h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    chart("week", { points, references: [{ value: 100, label: "Target" }] }, "480px"),
    chart("month", { points: days(30) }, "360px"),
    chart("touching", { points: days(150), series: series.slice(0, 2) }, "360px"),
    chart("equal", { points: equal, references: [{ value: 1000, label: "Target" }] }, "480px"),
    chart("year", { points: days(365) }, "360px"),
    chart("ninety", { points: days(90) }, "360px"),
    probe("chart-1", { color: "var(--chart-1)" }),
    probe("chart-2", { color: "var(--chart-2)" }),
    probe("danger", { color: "var(--danger)" }),
    probe("muted", { color: "var(--muted-foreground)" }),
    probe("card", { color: "var(--card)" }),
    probe("canvas", { color: "Canvas" }),
    probe("canvastext", { color: "CanvasText" }),
    probe("highlight", { color: "Highlight" }),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Stacked bars</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://chart-stack.pulse-ui.test"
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
export async function openStackPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  root: string,
  forced = false,
) {
  const context = await browser.newContext({ viewport: { width: 720, height: 1000 } })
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
  await page.locator('#year [role="group"] svg').waitFor()
  return { page, problems, close: () => context.close() }
}
