import type { Browser } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * The page of a lower bound in a `ChartGroup` that `browser-chart-group-bounds.test.ts` paints in
 * Chromium over the browser bundle, on a card's surface as a page's panel holds it, at the width
 * the page opens at: twenty days below zero with a lower bound every week (the lowest at the axis'
 * foot, its neighbours shorter), whose bars on a phone are 11 px wide, too narrow to hold an arrow
 * and wide enough to take one, so its arrows stand under their bars' ends and its plot keeps room
 * under its lowest tick for them; beside it the same days exact, without a bound, and a line of
 * the same days with two lower bounds at its peaks; probes of the roles and the system's colours
 * the arrows and the slots paint in; and how it opens in each mode. What the suite reads from the
 * page runs in the browser, so it stays in the suite's own file.
 */

const PAGE_JS = `
import { BarChart, ChartGroup, LineChart, createElement as h, createRoot } from "./pulse-ui.js"

// Twenty days: a lower bound every week below zero, -40 the axis' foot, between shorter bars.
const NET = Array.from({ length: 20 }, (_, i) =>
  i % 7 === 3 ? (i === 10 ? -40 : -24) : [12, -8, 20, 6, -14, 16, 4][i % 7],
)
const days = (values, bound) => values.map((value, i) => ({
  key: "m" + i,
  label: "Sep " + (i + 1),
  values: { net: bound(i) ? { atLeast: value } : value },
}))
// Peaks of 14, so each arrow over a peak stands clear of the grid line of 20 above it.
const LINE = Array.from({ length: 20 }, (_, i) => [6, 10, 14, 10, 6][i % 5])
const series = [{ key: "net", label: "Net change" }]
const chart = (Chart, label, points) => h(Chart, { label, categoryLabel: "Day", series, points })
const probe = (id, style) =>
  h("span", { id, style: { forcedColorAdjust: "none", ...style } }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    h("div", { id: "group", style: { background: "var(--card)", padding: "8px" } },
      h(ChartGroup, { label: "A month" },
        chart(BarChart, "net", days(NET, (i) => i % 7 === 3)),
        chart(BarChart, "exact", days(NET, () => false)),
        chart(LineChart, "line", days(LINE, (i) => i === 7 || i === 17)))),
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
  <head><meta charset="utf-8" /><title>A lower bound in a group</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://chart-group-bounds.pulse-ui.test"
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
export async function openGroupBoundsPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  { root, forced = false, width }: { root: string; forced?: boolean; width: number },
) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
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
  await page.locator('[role="group"][aria-label="line"] svg').waitFor()
  await fitViewportToPage(page)
  return { page, problems, close: () => context.close() }
}
