import type { Browser } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * The page of every chart that draws a lower bound, which `browser-chart-bounds.test.ts` paints
 * in Chromium over the browser bundle, each on a card's surface as a page's panel holds it, at the
 * width the page opens at: bars with a lower bound in each slot (one of 0), too narrow on a phone
 * to take an arrow, stacked bars whose whole and incident bar are lower bounds, bars below zero
 * with a lower bound hanging from the zero line and one too short to hold its arrow, a month of
 * days below zero whose bars are too narrow to take one on a phone (the lowest at the axis' foot)
 * and hold one each at 1240 px, lines with a lower bound in each
 * slot (one a point alone), a sparkline whose highest value is a lower bound inside a box that
 * clips, a heat grid in blue and one in red with lower bounds in their first three bands and their
 * lowest, a grid 300 px wide whose 13 px cells hold only the small arrow, a year's calendar with
 * lower bounds in December and June, and meter rows, whose figure says it;
 * probes of the roles and the system's colours the arrows and
 * the slots paint in; and how it opens in each mode. What the suite reads from the page runs in
 * the browser, so it stays in the suite's own file.
 */

const PAGE_JS = `
import {
  BarChart, HeatCalendar, HeatGrid, LineChart, MeterRows, Sparkline,
  createElement as h, createRoot,
} from "./pulse-ui.js"

const point = (i, values) => ({ key: "d" + i, label: "Nov " + (20 + i), values })
const three = (a, b, c) => (row, i) => point(i, { [a]: row[0], [b]: row[1], [c]: row[2] })
const series = [
  { key: "started", label: "Started" },
  { key: "ended", label: "Ended" },
  { key: "incidents", label: "Open incidents", kind: "incident" },
]
const BARS = [
  [120, 90, 2], [{ atLeast: 300 }, 140, 1], [160, { atLeast: 180 }, 0], [90, 70, { atLeast: 40 }],
  [{ atLeast: 0 }, 40, 3], [210, 150, 1], [180, 160, 2],
]
const parts = [
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "incidents", label: "Open incidents", kind: "incident" },
]
const STACKS = [[60, 50, 2], [{ atLeast: 140 }, 45, 1], [70, 30, { atLeast: 30 }], [55, 65, 0], [90, 20, 3]]
const NET = [40, -25, { atLeast: -30 }, { atLeast: 25 }, -10, { atLeast: -1 }].map((net, i) =>
  point(i, { net }),
)
// A month of days: a lower bound every week below zero, -40 the axis' foot, between shorter bars.
const DENSE = Array.from({ length: 30 }, (_, i) => ({
  key: "m" + i,
  label: "Sep " + (i + 1),
  values: { net: i % 7 === 3 ? { atLeast: i === 10 ? -40 : -24 } : [12, -8, 20, 6, -14, 16, 4][i % 7] },
}))
const LINES = [
  [120, 80, 2], [150, { atLeast: 110 }, 1], [{ atLeast: 240 }, 90, 3], [170, null, 2],
  [130, { atLeast: 95 }, { atLeast: 30 }], [160, null, 1], [140, 60, 2],
]
const SPARK = [12, 18, 15, { atLeast: 30 }, 22, 19, 25].map((value, i) => ({
  key: "s" + i, label: "Nov " + (20 + i), value,
}))
const columns = ["0:00", "4:00", "8:00", "12:00", "16:00", "20:00"].map((label, i) => ({
  key: "q" + i, label,
}))
// Five bands: 20 to 25 the top, 15 to 19, 10 to 14, 5 to 9, 0 to 4 the lowest.
const GRID = [
  [0, 3, 12, 7, 5, 1], [null, { atLeast: 25 }, 9, { atLeast: 17 }, 4, 2],
  [1, 5, { atLeast: 12 }, 4, 8, { atLeast: 0 }], [2, 6, 21, 8, 3, 0],
]
const rows = GRID.map((cells, r) => ({
  key: "r" + r,
  label: ["Mon", "Tue", "Wed", "Thu"][r],
  values: Object.fromEntries(cells.map((v, c) => [columns[c].key, v])),
}))
// Sixteen columns in 300 px: cells 13 px wide, room for the small arrow alone, in bands 1, 2 and 5.
const hours = Array.from({ length: 16 }, (_, i) => ({ key: "h" + i, label: i + ":00" }))
const CELLS = [{ atLeast: 25 }, 3, { atLeast: 17 }, 8, 12, { atLeast: 1 }, 21, 6]
const cells = [{
  key: "c", label: "Mon", values: Object.fromEntries(hours.map((h, i) => [h.key, CELLS[i % 8]])),
}]
const days = Array.from({ length: 365 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
  const bound = ["2026-12-21", "2026-12-28", "2026-06-15"].includes(date)
  return { date, value: bound ? { atLeast: 20 } : (i * 7) % 19 }
})
const meter = [
  { key: "approved", label: "Approved", value: 301 },
  { key: "rejected", label: "Rejected", value: { atLeast: 63 } },
]
const card = (id, child, style) =>
  h("div", { id, style: { background: "var(--card)", padding: "8px", ...style } }, child)
const chart = (Chart, id, props) =>
  card(id, h(Chart, { label: id, categoryLabel: "Day", ...props }))
const probe = (id, style) =>
  h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    chart(BarChart, "bars", { series, points: BARS.map(three("started", "ended", "incidents")) }),
    chart(BarChart, "stacked", {
      series: parts,
      points: STACKS.map(three("completed", "cancelled", "incidents")),
      stack: { label: "Ended" },
    }),
    chart(BarChart, "net", { series: [{ key: "net", label: "Net change" }], points: NET }),
    chart(BarChart, "dense", { series: [{ key: "net", label: "Net change" }], points: DENSE }),
    chart(LineChart, "lines", { series, points: LINES.map(three("started", "ended", "incidents")) }),
    card("spark", h(Sparkline, { label: "spark", categoryLabel: "Day", points: SPARK }), {
      width: "160px", overflow: "hidden",
    }),
    chart(HeatGrid, "grid", { columns, rows }),
    chart(HeatGrid, "red", { columns, rows, kind: "incident" }),
    card("cells", h(HeatGrid, { label: "cells", categoryLabel: "Hour", columns: hours, rows: cells }), {
      width: "300px", boxSizing: "border-box",
    }),
    card("calendar", h(HeatCalendar, { label: "calendar", days })),
    card("meter", h(MeterRows, { label: "meter", rows: meter })),
    probe("chart-1", { color: "var(--chart-1)" }),
    probe("chart-2", { color: "var(--chart-2)" }),
    probe("danger", { color: "var(--danger)" }),
    probe("foreground", { color: "var(--foreground)" }),
    probe("card", { color: "var(--card)" }),
    probe("canvas", { color: "Canvas" }),
    probe("canvastext", { color: "CanvasText" }),
    probe("highlight", { color: "Highlight" }),
    probe("graytext", { color: "GrayText" }),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Lower bounds</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://chart-bounds.pulse-ui.test"
const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

/**
 * The page over the browser bundle in a fresh context `width` px wide, its root's attributes
 * `root`, under forced colours where `forced`: every file it asks for that the bundle lacks, and
 * every error it throws, land in `problems`.
 */
export async function openBoundsPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  { root, forced = false, width }: { root: string; forced?: boolean; width: number },
) {
  const context = await browser.newContext({ viewport: { width, height: 1200 } })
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
  await page.locator('#calendar [role="group"] svg').waitFor()
  await fitViewportToPage(page)
  return { page, problems, close: () => context.close() }
}
