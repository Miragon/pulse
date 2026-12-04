/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { openGroupPage } from "./browser-chart-group.test-support.js"
import { fitViewportToPage } from "./browser-viewport.test-support.js"

/**
 * Small multiples as Chromium paints them over the browser bundle (pulse-ui.js and its
 * stylesheet), on a card's surface, in each mode a chart keeps its look in: light, dark, high
 * contrast (`data-cd-kontrast`) and forced colours. In every one the charts of one unit in a
 * `ChartGroup` draw one value axis (the same ticks, the zero line on the same row of each plot,
 * equal values equally tall, a larger value taller in proportion), the orders and their median
 * time to ship keep two axes of their own while every plot starts at one x and each day's bar
 * stands under the line chart's crosshair on that day, two columns stand side by side on one row,
 * a group of one chart draws as the chart alone (across the row in two columns), a chart that
 * lacks a day draws it unknown at that day's place, legends of two lines, of one and none hold one
 * row, so the plots of a row start on one line, charts whose points change order or move to new
 * days while they stay draw them, lined up, as alone, never failing their section, each mark
 * paints in its slot's colour (CanvasText under forced colours), the group paints nothing of its
 * own, and each chart reads as its own table. The page: `browser-chart-group.test-support.ts`.
 * Set PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every mode there.
 */

const TIMEOUT = { timeout: 60_000 }
/** How long a drawing that follows a click may take: far less than a broken one waits. */
const QUICK = { state: "attached", timeout: 5_000 } as const
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/** The colour each probe paints its text in, as Chromium computes it, by its id. */
const probesOf = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("main > span")].map((span) => [
        span.id,
        getComputedStyle(span).color,
      ]),
    ),
  )

/**
 * What a chart draws, in the page's px, by its name: its box, its ticks with the plot's left (the
 * grid lines' start) and the zero line's row, its bars' boxes and fills by point (a day with
 * nothing to draw `null`), its legend's items' rows, its line's stroke, the zero line's stroke,
 * and its table's rows.
 */
const chartOf = (page: Page, name: string) =>
  page.evaluate((label) => {
    const plot = document.querySelector(`[role="group"][aria-label="${label}"]:has(> svg)`)
    const chart = plot?.closest<HTMLElement>("[data-slot$='-chart']")
    const svg = plot?.querySelector("svg")
    if (!chart || !svg) throw new Error(`no chart ${label}`)
    const axis = [...svg.querySelectorAll('[data-slot="chart-value-axis"] > g')]
    const zero = axis
      .find((g) => g.querySelector("text")?.textContent === "0")
      ?.querySelector("line")
    if (!zero) throw new Error(`${label} has no zero line`)
    const box = (node: Element) => {
      const { left, right, top, bottom } = node.getBoundingClientRect()
      return { left, right, top, bottom }
    }
    const marks = [...svg.querySelectorAll('path[data-slot="chart-mark"]')]
    const line = svg.querySelector('[data-slot="chart-mark"] > path')
    return {
      box: box(chart),
      svgTop: svg.getBoundingClientRect().top,
      ticks: axis.map((g) => g.querySelector("text")?.textContent),
      plotLeft: zero.getBoundingClientRect().left,
      zero: zero.getBoundingClientRect().top,
      zeroStroke: getComputedStyle(zero).stroke,
      bars: marks.map((mark) => ({ ...box(mark), fill: getComputedStyle(mark).fill })),
      legend: [...chart.querySelectorAll('[data-slot="chart-legend"] > li')].map((item) =>
        Math.round(item.getBoundingClientRect().top),
      ),
      line: line ? getComputedStyle(line).stroke : null,
      table: [...chart.querySelectorAll("table tr")].map((row) =>
        [...row.children].map((cell) => cell.textContent),
      ),
    }
  }, name)

type Drawn = Awaited<ReturnType<typeof chartOf>>

/** A bar's height in px, how far it reaches from the zero line. */
const reach = (bar: Drawn["bars"][number]) => bar.bottom - bar.top

/**
 * Where each bar of a chart sits in its chart's box, and how far it reaches, to a hundredth of a
 * pixel: cards sit at fractions of one.
 */
const nearPlaces = (chart: Drawn) =>
  chart.bars.map((bar) =>
    [bar.left - chart.box.left, bar.top - chart.box.top, reach(bar)].map(
      (n) => Math.round(n * 100) / 100,
    ),
  )

/**
 * Where each point of a chart sits along the plot, read from what its plot shows on the arrow
 * keys: a bar chart's band (its middle), a line chart's crosshair, from Home to End.
 */
async function pointXs(page: Page, name: string, count: number) {
  await page.getByRole("group", { name, exact: true }).focus()
  await page.keyboard.press("Home")
  const xs: number[] = []
  for (let i = 0; i < count; i += 1) {
    xs.push(
      await page.evaluate((label) => {
        const plot = document.querySelector(`[role="group"][aria-label="${label}"]:has(> svg)`)
        const at = plot?.querySelector('[data-slot="chart-band"], [data-slot="chart-crosshair"]')
        if (!at) throw new Error(`${label} shows no point`)
        const { left, right } = at.getBoundingClientRect()
        return (left + right) / 2
      }, name),
    )
    await page.keyboard.press("ArrowRight")
  }
  return xs
}

describe("small multiples, painted in every mode", () => {
  it.each(MODES)(
    "%s: the charts of one unit draw one value axis, every mark in its slot's colour",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openGroupPage({ browser, bundle }, how.root, forced)
      try {
        const css = await probesOf(page)
        const north = await chartOf(page, "North")
        const south = await chartOf(page, "South")
        // 130 sets both axes; the lower bound counts at its bound, the unknown day not at all.
        expect(north.ticks, mode).toEqual(["-50", "0", "50", "100", "150"])
        expect(south.ticks, mode).toEqual(north.ticks)
        expect(north.zero - north.svgTop, mode).toBeCloseTo(south.zero - south.svgTop)
        expect(north.plotLeft, mode).toBeCloseTo(south.plotLeft)
        // 30 on the second and the last day of each: equal bars; 130 against 40 in proportion.
        expect(north.bars).toHaveLength(7)
        expect(south.bars).toHaveLength(6)
        const [n0, n1] = north.bars
        const [s0, s1] = south.bars
        expect(reach(n1), mode).toBeCloseTo(reach(s1))
        expect(reach(north.bars[6]), mode).toBeCloseTo(reach(south.bars[5]))
        expect(reach(s0) / reach(n0), mode).toBeCloseTo(130 / 40, 1)
        // The value below zero hangs from the zero line in North, on the scale both share.
        expect(north.bars[3].top, mode).toBeGreaterThan(north.zero)
        const ramp = forced ? css.canvastext : css["chart-1"]
        for (const bar of [...north.bars, ...south.bars]) expect(bar.fill, mode).toBe(ramp)
        expect(north.zeroStroke, mode).toBe(forced ? css.canvastext : css.muted)
        // The group paints nothing of its own: a transparent surface, no edge, the card's under it.
        const group = page.getByRole("group", { name: "Orders per region" })
        expect(
          await group.evaluate((node) => {
            const style = getComputedStyle(node)
            return [style.backgroundColor, style.borderTopWidth, style.outlineStyle]
          }),
        ).toEqual([expect.stringMatching(/^rgba\(\d+, \d+, \d+, 0\)$/), "0px", "none"])
        // Each chart reads as its own table, its own values in words, nothing added up.
        expect(south.table).toEqual([
          ["Day", "Orders"],
          ["Nov 20", "130"],
          ["Nov 21", "30"],
          ["Nov 22", "at least 90"],
          ["Nov 23", "count unknown"],
          ["Nov 24", "60"],
          ["Nov 25", "45"],
          ["Nov 26", "30"],
        ])
        if (SHOTS) {
          await fitViewportToPage(page)
          const shot = `chart-group-${mode.replace(/\s+/g, "-")}.png`
          await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
        }
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it.each(MODES)(
    "%s: two units keep two axes on one time axis, columns share a row, one chart draws alone",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openGroupPage({ browser, bundle }, how.root, forced)
      try {
        const css = await probesOf(page)
        const orders = await chartOf(page, "Orders")
        const time = await chartOf(page, "Median time to ship")
        expect(orders.ticks, mode).toEqual(["-50", "0", "50", "100"])
        expect(time.ticks, mode).toEqual(["0", "30m 0s", "1h 0m", "1h 30m"])
        expect(time.line, mode).toBe(forced ? css.canvastext : css["chart-1"])
        // The time chart's wider labels set both plots' start: the days line up, one under the
        // other, each day's bar under the line chart's crosshair on that day.
        expect(orders.plotLeft, mode).toBeCloseTo(time.plotLeft)
        expect(orders.box.top, mode).toBeLessThan(time.box.top)
        const bands = await pointXs(page, "Orders", 7)
        const crosshairs = await pointXs(page, "Median time to ship", 7)
        bands.forEach((x, i) => expect(Math.abs(x - (crosshairs[i] ?? 0)), mode).toBeLessThan(1))
        // Two columns from 600 px of the group's width: one row, two charts as wide, one axis.
        const east = await chartOf(page, "East")
        const west = await chartOf(page, "West")
        expect(east.box.top, mode).toBeCloseTo(west.box.top)
        expect(west.box.left, mode).toBeGreaterThan(east.box.right)
        expect(east.box.right - east.box.left, mode).toBeCloseTo(west.box.right - west.box.left)
        expect(east.ticks, mode).toEqual(west.ticks)
        expect(east.zero, mode).toBeCloseTo(west.zero)
        expect(east.bars[1].top, mode).toBeCloseTo(west.bars[1].top)
        // A group of one chart draws as the chart alone: its marks where the chart's alone lie.
        const grouped = await chartOf(page, "Grouped")
        const alone = await chartOf(page, "Alone")
        expect(grouped.ticks).toEqual(alone.ticks)
        const place = (chart: Drawn) =>
          chart.bars.map((bar) => [bar.left - chart.box.left, bar.top - chart.box.top, reach(bar)])
        expect(place(grouped), mode).toEqual(place(alone))
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it.each(MODES)(
    "%s: days line up by key, one chart spans its row, the plots of a row start on one line",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openGroupPage({ browser, bundle }, how.root, forced)
      try {
        // The time to ship lacks Nov 22: it draws the day unknown, at the place the orders have it.
        const time = await chartOf(page, "Time to ship")
        expect(
          time.table.map((row) => row[0]),
          mode,
        ).toEqual(["Day", "Nov 20", "Nov 21", "Nov 22", "Nov 23", "Nov 24"])
        const bands = await pointXs(page, "Shipped", 5)
        const crosshairs = await pointXs(page, "Time to ship", 5)
        bands.forEach((x, i) => expect(Math.abs(x - (crosshairs[i] ?? 0)), mode).toBeLessThan(1))
        // One chart in two columns spans the row: as wide as the chart alone, its marks alike.
        const lone = await chartOf(page, "Lone")
        const wide = await chartOf(page, "Wide")
        expect(lone.box.right - lone.box.left, mode).toBeCloseTo(wide.box.right - wide.box.left)
        expect(nearPlaces(lone), mode).toEqual(nearPlaces(wide))
        // A legend of two lines, one of one line and none: every plot as far below its chart's top.
        const wrapped = await chartOf(page, "Wrapped")
        const both = await chartOf(page, "Both")
        const single = await chartOf(page, "Single")
        // The long names take a line each, the short ones share one.
        expect(new Set(wrapped.legend).size, mode).toBe(2)
        expect(new Set(both.legend).size, mode).toBe(1)
        expect(wrapped.zero, mode).toBeCloseTo(both.zero)
        const below = (chart: Drawn) => chart.zero - chart.box.top
        expect(below(both), mode).toBeCloseTo(below(wrapped))
        expect(below(single), mode).toBeCloseTo(below(wrapped))
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it.each(MODES)(
    "%s: charts whose points change while they stay draw them, never failing their section",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openGroupPage({ browser, bundle }, how.root, forced)
      try {
        // The orders and their time move to the next week's days at once, and the processes of
        // a group of one come in a new order.
        await page.getByRole("button", { name: "Next week" }).click()
        await page.getByRole("table", { name: "Week time" }).getByText("Nov 27").waitFor(QUICK)
        const days = ["Day", "Nov 27", "Nov 28", "Nov 29", "Nov 30", "Nov 31"]
        expect(
          (await chartOf(page, "Week orders")).table.map((row) => row[0]),
          mode,
        ).toEqual(days)
        expect(
          (await chartOf(page, "Week time")).table.map((row) => row[0]),
          mode,
        ).toEqual(days)
        const bands = await pointXs(page, "Week orders", 5)
        const crosshairs = await pointXs(page, "Week time", 5)
        bands.forEach((x, i) => expect(Math.abs(x - (crosshairs[i] ?? 0)), mode).toBeLessThan(1))
        // The group of one draws its new order as the chart alone draws it.
        const grouped = await chartOf(page, "Top processes")
        const alone = await chartOf(page, "Top alone")
        expect(grouped.table, mode).toEqual(alone.table)
        expect(nearPlaces(grouped), mode).toEqual(nearPlaces(alone))
        expect(await page.getByText("This section can't show its data").count(), mode).toBe(0)
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )
})
