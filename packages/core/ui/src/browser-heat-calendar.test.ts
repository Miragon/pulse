/// <reference types="node" />
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { CALENDARS } from "./browser-heat-calendar.test-support.js"
import { cellsOf, hatchOf, openHeatPage, probesOf } from "./browser-heat-grid.test-support.js"
import { BANDS } from "./components/charts/heat-calendar.test-support.js"

/**
 * A HeatCalendar as Chromium paints it over the browser bundle (pulse-ui.js and its stylesheet),
 * in each mode a chart keeps its look in: light, dark, high contrast (`data-cd-kontrast`) and
 * forced colours. Its days take the heat grid's cells, whose pixels `browser-heat-grid.test.ts`
 * reads: each day computes its band's role as its fill (the red bands for incidents) and the
 * border role as its edge, an unknown day the hatch, a day outside the range no cell; under forced
 * colours the system's canvas inside a CanvasText edge with a CanvasText mark by band. A year at
 * 1240 px shares the width among its 53 weeks; at 360 px its weeks scroll sideways in the named
 * region, the latest first, the weekdays beside it, the page never scrolling, and the keys bring
 * the day they reach into view, while a press or a tap over a place of no day moves no week, and
 * a touch that is no tap leaves a later focus its own. Set PULSE_UI_BROWSER_SHOTS to a folder to
 * keep a screenshot of every mode there.
 */

const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/**
 * How a calendar's weeks lie: the region's scroll room and where it stands, the weekdays' drawing
 * beside it, the month labels, and whether the page itself scrolls sideways.
 */
const weeksOf = (page: Page, id: string) =>
  page.evaluate((calendarId) => {
    const region = document.querySelector<HTMLElement>(`#${calendarId} [role="group"]`)
    if (!region) throw new Error(`no region in #${calendarId}`)
    const gutter = region.parentElement?.querySelector(":scope > svg")
    const months = [...region.querySelectorAll('[data-slot="heat-month-axis"] text')]
    return {
      scrollWidth: region.scrollWidth,
      clientWidth: region.clientWidth,
      scrollLeft: region.scrollLeft,
      regionLeft: region.getBoundingClientRect().left,
      gutterRight: gutter?.getBoundingClientRect().right ?? Number.NaN,
      gutterRows: gutter?.querySelectorAll("text").length ?? 0,
      months: months.map((text) => text.textContent),
      pageScrolls: document.documentElement.scrollWidth > window.innerWidth,
    }
  }, id)

/** Each day of the calendar `id` computes its band, its edge, its mark and its hatch as it must. */
async function expectDays(page: Page, id: string, prefix: string, forced: boolean) {
  const probes = await probesOf(page)
  const cells = await cellsOf(page, id)
  expect(
    cells.map((cell) => cell.band),
    id,
  ).toEqual(BANDS)
  for (const cell of cells.filter((day) => day.band !== "unknown")) {
    const name = `${id} ${String(cell.band)}`
    const fill = forced ? probes.canvas : probes[`${prefix}${String(cell.band)}`]
    const stroke = forced ? probes.canvastext : probes.border
    expect([cell.fill, cell.stroke], name).toEqual([fill, stroke])
    if (cell.mark !== null) expect(cell.mark, name).toBe(forced ? probes.canvastext : "none")
  }
  for (const cell of cells) if (cell.band === "unknown") expect(cell.fill).toMatch(/^url\(/)
  expect((await hatchOf(page, id)).stroke).toBe(forced ? probes.canvastext : probes.muted)
  // The mark fills a band's cell from its foot: none for the lowest, half, the whole.
  expect(new Map(cells.map((cell) => [cell.band, cell.share]))).toEqual(
    new Map([
      ["5", 0],
      ["1", 1],
      ["3", 0.5],
      ["unknown", 0],
    ]),
  )
}

/** The year at 1240 px: every week in view, a day's cell about as wide as tall, no scroll. */
async function expectWide(page: Page) {
  const weeks = await weeksOf(page, "wide")
  expect(weeks.scrollWidth).toBeLessThanOrEqual(weeks.clientWidth)
  expect(weeks.months).toHaveLength(12)
  const cells = await cellsOf(page, "wide")
  expect(cells).toHaveLength(365)
  for (const cell of cells) expect(cell.right - cell.left).toBeGreaterThan(18)
}

/**
 * The year at 360 px: its weeks scroll in their region, the latest in view first, the weekdays
 * beside it, the page never wider than the window; the keys bring the year's first day into view.
 */
async function expectNarrow(page: Page) {
  const weeks = await weeksOf(page, "narrow")
  expect(weeks.scrollWidth).toBe(2 * 2 + 53 * 12)
  expect(weeks.clientWidth).toBeLessThan(360)
  expect(weeks.scrollLeft + weeks.clientWidth).toBeGreaterThanOrEqual(weeks.scrollWidth - 1)
  expect(weeks.gutterRows).toBe(7)
  expect(weeks.gutterRight).toBeLessThanOrEqual(weeks.regionLeft)
  expect(weeks.months).toHaveLength(12)
  expect(weeks.pageScrolls).toBe(false)
  await page.getByRole("group", { name: "narrow" }).focus()
  const day = page.locator('#narrow [data-slot="chart-tooltip"] p').first()
  expect(await day.textContent()).toBe("Thursday, December 31, 2026")
  await page.keyboard.press("Control+Home")
  expect(await day.textContent()).toBe("Thursday, January 1, 2026")
  expect((await weeksOf(page, "narrow")).scrollLeft).toBeLessThanOrEqual(4)
  await page.keyboard.press("ArrowRight")
  expect(await day.textContent()).toBe("Thursday, January 8, 2026")
}

/** The keys ring the day they reach in the muted foreground, Highlight under forced colours. */
async function expectRing(page: Page, forced: boolean) {
  const probes = await probesOf(page)
  await page.getByRole("group", { name: "march" }).focus()
  await page.keyboard.press("ArrowUp")
  const ring = page.locator('#march [data-slot="heat-active"]')
  expect(await ring.evaluate((rect) => getComputedStyle(rect).stroke)).toBe(
    forced ? probes.highlight : probes.muted,
  )
  const tooltip = await page.locator('#march [data-slot="chart-tooltip"]').textContent()
  expect(tooltip).toBe("Tuesday, March 24, 20268")
}

/**
 * A mouse's press over a place of no day of the narrow year, scrolled to January: Sunday, December
 * 28, 2025, four rows above Thursday, January 1. It focuses the weeks and moves none, and shows no
 * day; the first key brings the last day into view.
 */
async function expectPressStays(page: Page) {
  const region = page.getByRole("group", { name: "narrow" })
  await region.evaluate((element) => {
    element.scrollLeft = 0
  })
  const [first, second] = await cellsOf(page, "narrow")
  if (!first || !second) throw new Error("no days in #narrow")
  const step = second.top - first.top
  await page.mouse.click(first.left + 2, first.top - 4 * step + 2)
  const tooltip = page.locator('#narrow [data-slot="chart-tooltip"]')
  expect(await region.evaluate((element) => element === document.activeElement)).toBe(true)
  expect((await weeksOf(page, "narrow")).scrollLeft).toBe(0)
  expect(await tooltip.count()).toBe(0)
  await page.keyboard.press("ArrowUp")
  expect(await tooltip.locator("p").first().textContent()).toBe("Thursday, December 31, 2026")
  const weeks = await weeksOf(page, "narrow")
  expect(weeks.scrollLeft + weeks.clientWidth).toBeGreaterThanOrEqual(weeks.scrollWidth - 1)
}

/** Saturday, November 21, 2026, a day in the narrow year's last weeks. */
const NOV_21 = 324

/** The narrow year's weeks: where they stand, whether they hold the focus, the tooltip's day. */
const narrowOf = (page: Page) =>
  page.evaluate(() => {
    const region = document.querySelector<HTMLElement>('#narrow [role="group"]')
    if (!region) throw new Error("no region in #narrow")
    const day = document.querySelector('#narrow [data-slot="chart-tooltip"] p')
    const ring = region.querySelector('[data-slot="heat-active"]')?.getBoundingClientRect()
    const { left, right } = region.getBoundingClientRect()
    return {
      scrollLeft: region.scrollLeft,
      end: region.scrollWidth - region.clientWidth,
      focused: region === document.activeElement,
      day: day?.textContent ?? null,
      ringInView: ring !== undefined && ring.left >= left && ring.right <= right,
    }
  })

/**
 * The narrow year's weeks after `act` ran in the page on its region, and two frames for them to
 * draw: scrolled to `left` (their end where `null`) and the focus taken off, or focused by script.
 * It acts once the weeks stand still for five frames, the fling of a swipe ended.
 */
const onNarrow = (page: Page, act: { scrollTo: number | null } | "focus") =>
  page.evaluate(async (what) => {
    const region = document.querySelector<HTMLElement>('#narrow [role="group"]')
    if (!region) throw new Error("no region in #narrow")
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    for (let still = 0, at = region.scrollLeft; still < 5; still += 1) {
      await frame()
      if (region.scrollLeft !== at) [still, at] = [-1, region.scrollLeft]
    }
    if (what === "focus") region.focus()
    else {
      region.blur()
      region.scrollLeft = what.scrollTo ?? region.scrollWidth
    }
    await frame()
    await frame()
  }, act)

/**
 * Touch on the narrow year, as Chromium's own touch input sends it. With the weeks at January, a
 * tap over Sunday, December 28, 2025, focuses them and moves none (pointerdown, pointerup, then
 * the mouse's mousedown, focus and click). A touch gesture over that place that is no tap sends
 * no mousedown and no focus, so a later focus by script brings the last day into view. A swipe
 * from Saturday, November 21, keeps the day under the finger, and a later focus by script brings
 * that day into view.
 */
async function expectTouch(page: Page) {
  await onNarrow(page, { scrollTo: 0 })
  const [first, second] = await cellsOf(page, "narrow")
  if (!first || !second) throw new Error("no days in #narrow")
  const step = second.top - first.top
  const empty = { x: Math.round(first.left + 2), y: Math.round(first.top - 4 * step + 2) }
  await page.touchscreen.tap(empty.x, empty.y)
  expect(await narrowOf(page)).toMatchObject({ scrollLeft: 0, focused: true, day: null })
  const cdp = await page.context().newCDPSession(page)
  await onNarrow(page, { scrollTo: 0 })
  const gesture = { ...empty, yDistance: -30, gestureSourceType: "touch" } as const
  await cdp.send("Input.synthesizeScrollGesture", gesture)
  expect(await narrowOf(page)).toMatchObject({ focused: false, day: null })
  await onNarrow(page, "focus")
  const last = await narrowOf(page)
  expect(last.day).toBe("Thursday, December 31, 2026")
  expect(last.scrollLeft).toBeGreaterThanOrEqual(last.end - 1)
  await onNarrow(page, { scrollTo: null })
  const day = (await cellsOf(page, "narrow"))[NOV_21]
  if (!day) throw new Error("no November 21 in #narrow")
  const at = {
    x: Math.round((day.left + day.right) / 2),
    y: Math.round((day.top + day.bottom) / 2),
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] })
  for (let moved = 10; moved <= 60; moved += 10) {
    const touchPoints = [{ x: at.x + moved, y: at.y }]
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints })
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  await onNarrow(page, { scrollTo: 0 })
  await onNarrow(page, "focus")
  // The swipe keeps the day under the finger when the browser took it, a Saturday of those weeks.
  const kept = await narrowOf(page)
  expect([kept.day, kept.ringInView]).toEqual([expect.stringMatching(/^Saturday, /), true])
  await cdp.detach()
}

describe("a heat calendar, painted in every mode", () => {
  it.each(MODES)(
    "%s: each day in its band, a year at 360 and 1240 px",
    TIMEOUT,
    async (mode, how) => {
      const forced = how.forced === true
      const { page, problems, close } = await openHeatPage(
        { browser, bundle },
        how.root,
        forced,
        CALENDARS,
      )
      try {
        await expectDays(page, "march", "chart-", forced)
        await expectDays(page, "incidents", "chart-danger-", forced)
        await expectWide(page)
        await expectNarrow(page)
        await expectRing(page, forced)
        const shot = `heat-calendar-${mode.replace(/\s+/g, "-")}.png`
        if (SHOTS) await page.screenshot({ path: join(SHOTS, shot), fullPage: true })
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it("moves no week on a press at a place of no day", TIMEOUT, async () => {
    const light = ' data-theme="light"'
    const { page, problems, close } = await openHeatPage(
      { browser, bundle },
      light,
      false,
      CALENDARS,
    )
    try {
      await expectPressStays(page)
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })

  it(
    "moves no week on a tap, and a touch that is no tap leaves a later focus its own",
    TIMEOUT,
    async () => {
      const touch = { ...CALENDARS, touch: true }
      const { page, problems, close } = await openHeatPage(
        { browser, bundle },
        ' data-theme="light"',
        false,
        touch,
      )
      try {
        await expectTouch(page)
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )
})
