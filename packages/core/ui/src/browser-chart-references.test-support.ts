import type { Browser } from "playwright"
import type { BrowserBundle } from "../scripts/browser-bundle.mjs"

/**
 * The page of charts with reference lines that `browser-chart-references.test.ts` paints in
 * Chromium, how it opens in each mode, what each chart draws, and the one rule its words keep,
 * checked on what a mode painted: no reference's words across any line the plot draws but their
 * own, and no reference's words without two dashes of their line.
 */

const PAGE_JS = `
import { BarChart, LineChart, createElement as h, createRoot } from "./pulse-ui.js"

const ORDERS = [120, 340, 560, 280, 610, 450, 380]
const PROFITS = [80, -60, -90, 40, -70, -100, -85, -95, -75, -65]
const points = (values) => values.map((v, i) => ({
  key: "d" + i, label: "Nov " + (20 + i), values: { v, w: Math.round(v / 3) },
}))
const one = [{ key: "v", label: "Orders" }]
const two = [...one, { key: "w", label: "Returns" }]
const target = [{ value: 500, label: "Target" }]
const floor = { value: -15, label: "Floor" }
const quarter = [
  { value: 900, label: "Target" },
  { value: 1000, label: "Contractual limit for the whole quarter" },
]
const swing = { series: one, points: points([-500, 400, -300, 600, -200, 500]) }
const chart = (id, Chart, props, style) =>
  h("div", { id, style }, h(Chart, { label: id, categoryLabel: "Day", ...props }))
const probe = (id, style) => h("span", { id, style }, id)

createRoot(document.getElementById("root")).render(
  h("main", { style: { display: "flex", flexDirection: "column", gap: "24px", padding: "16px" } },
    chart("bars", BarChart, { series: one, points: points(ORDERS), references: target }),
    chart("lines", LineChart, {
      series: two, points: points(ORDERS), references: [{ value: 450, label: "Target" }],
    }),
    chart("close", LineChart, {
      series: one,
      points: points(ORDERS),
      references: [{ value: 500, label: "Target" }, { value: 520, label: "Limit" }],
    }),
    chart("top", LineChart, {
      series: one, points: points([120, 240, 180]), references: [{ value: 400, label: "Limit" }],
    }),
    chart("narrow", BarChart, {
      series: one,
      unit: "duration",
      points: points([5400000, 2700000, 1800000, 4500000]),
      references: [{ value: 3600000, label: "Agreed time to the first answer under our service level" }],
    }, { width: "360px" }),
    chart("edge", LineChart, {
      series: one,
      points: points([600, 700, 820, 750, 640]),
      references: [{ value: 900, label: "Target" }, { value: 1000, label: "Limit" }],
    }),
    chart("over", BarChart, {
      series: two, points: points([700, 650, 800, 600, 750, 680, 720]), references: target,
    }),
    chart("zero", BarChart, {
      series: one,
      points: points([-200, 300, 150, -80]),
      references: [{ value: 0, label: "Break-even" }],
    }),
    chart("long", BarChart, {
      series: one,
      points: points([600, 700, 820, 750, 640]),
      references: [
        { value: 900, label: "Service level target" },
        { value: 1000, label: "Contractual limit" },
      ],
    }, { width: "360px" }),
    chart("floor", BarChart, {
      series: one, points: points(PROFITS), references: [{ value: 0, label: "Break-even" }, floor],
    }, { width: "360px" }),
    chart("lonefloor", BarChart, {
      series: one, points: points(PROFITS), references: [floor],
    }, { width: "360px" }),
    chart("edgelong", LineChart, {
      series: one, points: points([600, 700, 820, 750, 640]), references: quarter,
    }, { width: "360px" }),
    chart("edgewide", BarChart, {
      series: one, points: points([600, 700, 820, 750, 640]), references: quarter,
    }, { width: "480px" }),
    chart("nearabove", LineChart, { ...swing, references: [{ value: 9, label: "Plan" }] }, {
      width: "480px",
    }),
    chart("nearbelow", LineChart, { ...swing, references: [{ value: -9, label: "Floor" }] }, {
      width: "480px",
    }),
    chart("bare", LineChart, swing, { width: "480px" }),
    probe("muted", { color: "var(--muted-foreground)" }),
    probe("ramp", { color: "var(--chart-1)" }),
    probe("danger", { color: "var(--danger)" }),
    probe("surface", { backgroundColor: "var(--card)" }),
  ),
)
`

/** The charts that draw references, by id (`bare` draws `nearabove`'s plot without one). */
export const CHARTS = [
  "bars",
  "lines",
  "close",
  "top",
  "narrow",
  "edge",
  "over",
  "zero",
  "long",
  "floor",
  "lonefloor",
  "edgelong",
  "edgewide",
  "nearabove",
  "nearbelow",
]
/** The charts with a reference at zero, and its place among the chart's references. */
const AT_ZERO: Readonly<Record<string, number>> = { zero: 0, floor: 0 }
/** How many lines each chart draws: a reference at zero draws none, the zero line its line. */
export const LINES = [1, 1, 2, 1, 1, 2, 1, 0, 2, 1, 1, 2, 2, 1, 1]
/**
 * Their words at a 16 px root in every mode, in the order of the page: the long limit on its line
 * at the axis' top cut to what leaves two dashes of it showing at 360 px, whole at 480 px.
 */
export const WORDS = [
  "Target: 500",
  "Target: 450",
  "Target: 500",
  "Limit: 520",
  "Limit: 400",
  "Agreed time to the first answ…: 1h 0m",
  "Target: 900",
  "Limit: 1,000",
  "Target: 500",
  "Break-even: 0",
  "Service level target: 900",
  "Contractual limit: 1,000",
  "Break-even: 0",
  "Floor: -15",
  "Floor: -15",
  "Target: 900",
  "Contractual limit for the whol…: 1,000",
  "Target: 900",
  "Contractual limit for the whole quarter: 1,000",
  "Plan: 9",
  "Floor: -9",
]

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>References</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const ORIGIN = "http://chart-references.pulse-ui.test"
const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

/** Each mode: the root's attributes, and whether the page runs under forced colours. */
export const MODES: readonly (readonly [string, { root: string; forced?: boolean }])[] = [
  ["light", { root: ' data-theme="light"' }],
  ["dark", { root: ' data-theme="dark"' }],
  ["high contrast", { root: ' data-theme="light" data-cd-kontrast="hoch"' }],
  ["forced colours", { root: "", forced: true }],
]

/**
 * The page over the browser bundle in a fresh context, its root's attributes `root`, under forced
 * colours where `forced`: every file it asks for that the bundle lacks, and every error it throws,
 * land in `problems`.
 */
export async function openPage(
  { browser, bundle }: { browser: Browser; bundle: BrowserBundle },
  root: string,
  forced = false,
) {
  const context = await browser.newContext({ viewport: { width: 720, height: 4200 } })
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
  await page.locator('#nearbelow [data-slot="chart-references"]').waitFor()
  return { page, problems, close: () => context.close() }
}

/** A box on the page, in px. */
interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** What a chart paints, as the suite reads it from the page (each row a line's top, in px). */
export interface Drawn {
  plot: { left: number; right: number; top: number; foot: number; svgTop: number }
  /** The value axis' hairlines, the zero line among them. */
  grid: number[]
  /** The reference lines, each with the stretches its dash paints along its row. */
  lines: { y: number; stretches: number[][] }[]
  words: (Box & { text: string | null })[]
  zeroRow: number
}

/** How far words beside their line stand off it at most, as Chromium sets their glyphs. */
const BESIDE = 8
/** The shortest stretch of its dash a drawn line paints beside its words: two dashes of `4 3`. */
const STRETCH = 14

const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** Whether a line on the row `y` (its top), 1 px high, runs into `box`. */
const crosses = (box: Box, y: number) => y + 1 > box.top && y < box.bottom

/** Whether words are by their own line on the row `own`: on it, or beside it close by. */
const byOwn = (box: Box, own: number) =>
  crosses(box, own) ||
  (own >= box.bottom && own - box.bottom <= BESIDE) ||
  (box.top >= own && box.top - own <= BESIDE)

/** Each drawn line that paints no stretch of two dashes beside its words, its path empty or cut. */
const dashless = (id: string, chart: Drawn) =>
  chart.lines.flatMap(({ y, stretches }) =>
    stretches.some(([from = 0, to = 0]) => to - from >= STRETCH)
      ? []
      : [`${id}: the line at ${String(y)} shows no two dashes`],
  )

/**
 * Where a reference's words break the one rule of the lines a plot draws, each in words: across a
 * line other than their own (another reference's dash, or the zero line, whether a reference at
 * zero names it or not), over other words, away from their own line, or past the plot (words on
 * their line may rise to the drawing's top, as the top tick's label does). And where they cross a
 * hairline other than their own line's row, which none of these charts needs. The words and the
 * references come in the page's order, every reference of these charts drawn, so a word's own line
 * is the row of its index: a reference at zero's the zero line, which it draws no dash on. A dash
 * runs into no words of its own, broken under them, and paints two dashes beside them at least,
 * never a path drawn empty, so no words stand without their line.
 */
export function misplaced(id: string, chart: Drawn): string[] {
  const { plot, zeroRow } = chart
  const at = AT_ZERO[id]
  const dashes = chart.lines.map((line) => line.y)
  const rows = at === undefined ? dashes : [...dashes.slice(0, at), zeroRow, ...dashes.slice(at)]
  const lines = [{ y: zeroRow, stretches: [[plot.left, plot.right]] }, ...chart.lines]
  const under = (word: Box) =>
    lines.filter(
      ({ y, stretches }) =>
        crosses(word, y) &&
        stretches.some(([from = 0, to = 0]) => from < word.right && word.left < to),
    )
  const words = chart.words.flatMap((word, i) => {
    const name = `${id}: "${String(word.text)}"`
    const own = rows[i]
    const onOwn = crosses(word, own)
    return [
      ...(word.left < plot.left || word.right > plot.right ? [`${name} past the plot's side`] : []),
      ...(word.top < (onOwn ? plot.svgTop : plot.top) ? [`${name} above the plot`] : []),
      ...(word.bottom > plot.foot ? [`${name} below the plot`] : []),
      ...under(word).map(({ y }) => `${name} across ${y === zeroRow ? "the zero line" : "a dash"}`),
      ...chart.words
        .filter((other, j) => j > i && overlap(word, other))
        .map((other) => `${name} over "${String(other.text)}"`),
      ...(byOwn(word, own) ? [] : [`${name} away from its line`]),
      ...chart.grid
        .filter((row) => crosses(word, row) && !(onOwn && Math.abs(own - row) < 1))
        .map(() => `${name} across a hairline`),
    ]
  })
  return [...words, ...dashless(id, chart)]
}
