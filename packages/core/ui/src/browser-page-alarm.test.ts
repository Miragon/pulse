/// <reference types="node" />
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { MODES } from "./browser-chart-references.test-support.js"
import { openHeatPage } from "./browser-heat-grid.test-support.js"
import { ALARM_PAGE, SURFACES } from "./browser-page-alarm.test-support.js"

/**
 * A page's own alarm (owner decision K3 of #768) as Chromium paints it over the browser bundle,
 * in light, dark, high contrast (`data-cd-kontrast`) and forced colours: a figure's and a badge's
 * icon in its tone (the system's text under forced colours) as an engine situation of its tone
 * draws it, the number in the foreground, a badge on the raised surface, never a tint; a state
 * label's words in sight on a wide container, its icon alone on a narrow one, and without
 * `iconOnlyBelow` its words in sight at a phone's width; the alarm series of a bar chart, a line chart and a stack on
 * `--danger` (Highlight under forced colours), read in pixels too; a heat grid's and a calendar's
 * cells on the red bands, `--chart-danger-1` to `--chart-danger-5`. The page:
 * `browser-page-alarm.test-support.ts`. Set PULSE_UI_BROWSER_SHOTS to a folder to keep a
 * screenshot of every surface in every mode there, at 360 and 1240 px.
 */

const TIMEOUT = { timeout: 120_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
/** The widths the screenshots are taken at: a phone and a desktop. */
const SHOT_WIDTHS = [360, 1240]

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/** The pixel Chromium paints at a point of the page, as `r,g,b`. */
async function pixelAt(page: Page, x: number, y: number): Promise<string> {
  const clip = { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 }
  const png = (await page.screenshot({ clip })).toString("base64")
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
  }, png)
}

/**
 * A computed colour as the pixel `r,g,b` a canvas paints it in over its `ground`: forced colours'
 * Highlight is translucent in Chromium's palette, so it paints as a mix with the surface under it.
 */
const paint = (page: Page, colour = "", ground = "") =>
  page.evaluate(
    ([css, under]) => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })
      if (ctx === null) throw new Error("no canvas")
      for (const fill of [under, css]) {
        ctx.fillStyle = fill
        ctx.fillRect(0, 0, 1, 1)
      }
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(",")
    },
    [colour, ground],
  )

/** The colour each probe paints its text in, by its id: the roles and the system's colours. */
const probesOf = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("#probes > span")].map((span) => [
        span.id,
        getComputedStyle(span).color,
      ]),
    ),
  )

/** A figure's or a badge's colours: its icon's, its number's, its ground, and its title. */
const countOf = (page: Page, id: string) =>
  page.evaluate((holder) => {
    const count = document.querySelector(`#${holder} [data-slot]`)
    if (count === null) throw new Error(`no count in #${holder}`)
    const number = [...count.querySelectorAll("span")].find(
      (span) => !span.classList.contains("sr-only") && span.textContent !== "",
    )
    return {
      icon: getComputedStyle(count.querySelector("svg") ?? count).color,
      number: number ? getComputedStyle(number).color : null,
      ground: getComputedStyle(count).backgroundColor,
      title: count.getAttribute("title"),
    }
  }, id)

/** Each state label of a section: whether its words are in sight, its icon's width and colour. */
const labelsOf = (page: Page, id: string) =>
  page.evaluate(
    (section) =>
      [...document.querySelectorAll(`#${section} [data-slot="alarm-label"]`)].map((label) => {
        const words = label.querySelector("span")
        const icon = label.querySelector("svg")
        return {
          shown: words !== null && getComputedStyle(words).position !== "absolute",
          iconWidth: icon?.getBoundingClientRect().width ?? 0,
          icon: icon ? getComputedStyle(icon).color : null,
          title: label.getAttribute("title"),
        }
      }),
    id,
  )

/** Each mark of a chart's plot: its series' slot, its computed fill, stroke and dash, its box. */
const marksOf = (page: Page, id: string) =>
  page.evaluate(
    (section) =>
      [...document.querySelectorAll(`#${section} [role="group"] [data-slot="chart-mark"]`)].map(
        (mark) => {
          const shape = mark.tagName === "g" ? (mark.querySelector("path") ?? mark) : mark
          const { fill, stroke, strokeDasharray } = getComputedStyle(shape)
          const { left, right, top, bottom } = shape.getBoundingClientRect()
          const slot = mark.getAttribute("data-series")
          return { slot, fill, stroke, dash: strokeDasharray, left, right, top, bottom }
        },
      ),
    id,
  )

/** Each heat cell of a section: its band and the fill Chromium computes for it, and its box. */
const cellsOf = (page: Page, id: string) =>
  page.evaluate(
    (section) =>
      [...document.querySelectorAll(`#${section} [role="group"] [data-slot="heat-cell"]`)].map(
        (cell) => {
          const box = (cell.tagName === "rect" ? cell : cell.querySelector("rect")) ?? cell
          const { left, right, top, bottom } = box.getBoundingClientRect()
          const band = cell.getAttribute("data-band")
          return { band, fill: getComputedStyle(box).fill, left, right, top, bottom }
        },
      ),
    id,
  )

/** The names Chromium's accessibility tree gives the page's buttons. */
async function buttonNames(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page)
  const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as {
    nodes: { role?: { value?: string }; name?: { value?: string } }[]
  }
  return nodes.filter((n) => n.role?.value === "button").map((n) => n.name?.value ?? "")
}

/** Waits until the charts have measured a new viewport's width and drawn at it. */
const settled = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )

/** Keeps a screenshot of every surface at each of {@link SHOT_WIDTHS} in `SHOTS`, if set. */
async function keepShots(page: Page, mode: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  for (const width of SHOT_WIDTHS) {
    await page.setViewportSize({ width, height: 1400 })
    await settled(page)
    for (const surface of SURFACES) {
      const path = join(SHOTS, `${surface}--${mode.replace(/ /g, "-")}--${String(width)}.png`)
      await page.locator(`[data-shot="${surface}"]`).screenshot({ path })
    }
  }
}

/** A ground that paints nothing: no alpha, whatever its channels. */
const TRANSPARENT = /, 0\)$/

describe.each(MODES)("a page's alarm in %s", (mode, { root, forced = false }) => {
  it("draws its icon in its tone beside a neutral number, never on a tint", TIMEOUT, async () => {
    const { page, problems, close } = await openHeatPage(
      { browser, bundle },
      root,
      forced,
      ALARM_PAGE,
    )
    try {
      const css = await probesOf(page)
      const tone = (name: string) => (forced ? css.canvastext : css[name])
      const text = forced ? css.canvastext : css.foreground
      for (const [id, name] of [
        ["figure-danger", "danger"],
        ["figure-warning", "warning"],
        ["badge-danger", "danger"],
        ["badge-warning", "warning"],
      ] as const) {
        const count = await countOf(page, id)
        expect(count.icon, `${mode} ${id}`).toBe(tone(name))
        expect(count.number, `${mode} ${id}`).toBe(text)
      }
      for (const shape of ["figure", "badge"]) {
        for (const tone of ["danger", "warning"]) {
          const situation = await countOf(page, `situation-${shape}-${tone}`)
          const alarm = await countOf(page, `alarm-${shape}-${tone}`)
          expect([alarm.icon, alarm.number], `${mode} ${shape} ${tone}`).toEqual([
            situation.icon,
            situation.number,
          ])
        }
      }
      expect((await countOf(page, "figure-danger")).ground).toMatch(TRANSPARENT)
      expect((await countOf(page, "badge-danger")).ground).toBe(forced ? css.canvas : css.raised)
      expect((await countOf(page, "badge-warning")).title).toBe(
        "12 shipments\nPast the delivery date",
      )
      expect(await buttonNames(page)).toContain("12 shipments Past the delivery date")
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })

  it(
    "shows a state label's words on a wide container, its icon alone on a narrow one",
    TIMEOUT,
    async () => {
      const { page, problems, close } = await openHeatPage(
        { browser, bundle },
        root,
        forced,
        ALARM_PAGE,
      )
      try {
        const css = await probesOf(page)
        const narrow = await labelsOf(page, "alarm-label-narrow")
        const wide = await labelsOf(page, "alarm-label-wide")
        expect(narrow.map((label) => label.shown)).toEqual([false, false])
        expect(wide.map((label) => label.shown)).toEqual([true, true])
        for (const label of [...narrow, ...wide]) expect(label.iconWidth).toBe(16)
        expect(narrow.map((label) => label.title)).toEqual([
          "SLA breached",
          "Past the delivery date",
        ])
        expect(wide.map((label) => label.icon)).toEqual(
          forced ? [css.canvastext, css.canvastext] : [css.danger, css.warning],
        )
        // At a phone's width a label with iconOnlyBelow under 24rem shows its icon alone, one
        // without it its words, which truncate before they push the row sideways.
        await page.setViewportSize({ width: 360, height: 1400 })
        await settled(page)
        const phone = await labelsOf(page, "alarm-label-wide")
        const words = await labelsOf(page, "alarm-label-words")
        expect(phone.map((label) => label.shown)).toEqual([false, false])
        expect(words.map((label) => label.shown)).toEqual([true, true])
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it(
    "draws a chart's alarm series on --danger beside the ramp, beside a stack too",
    TIMEOUT,
    async () => {
      const { page, problems, close } = await openHeatPage(
        { browser, bundle },
        root,
        forced,
        ALARM_PAGE,
      )
      try {
        const css = await probesOf(page)
        const red = forced ? css.highlight : css.danger
        const ground = forced ? css.canvas : css.card
        // The page runs past the viewport: a pixel is read where the section is in sight.
        await page.locator("#bar-chart").scrollIntoViewIfNeeded()
        const bars = await marksOf(page, "bar-chart")
        const alarms = bars.filter((mark) => mark.slot === "danger")
        expect(alarms.length).toBeGreaterThan(0)
        for (const mark of alarms) expect(mark.fill, mode).toBe(red)
        for (const mark of bars.filter((m) => m.slot === "first")) {
          expect(mark.fill, mode).toBe(forced ? css.canvastext : css["chart-1"])
        }
        const tallest = alarms.reduce((a, b) => (b.bottom - b.top > a.bottom - a.top ? b : a))
        const middle = {
          x: (tallest.left + tallest.right) / 2,
          y: (tallest.top + tallest.bottom) / 2,
        }
        expect(await pixelAt(page, middle.x, middle.y)).toBe(await paint(page, red, ground))
        const [first, line] = await marksOf(page, "line-chart")
        expect(line?.slot).toBe("danger")
        expect(line?.stroke).toBe(red)
        expect([first?.dash, line?.dash]).toEqual(["none", "none"])
        const stack = await marksOf(page, "stacked-bar-chart")
        stack.forEach((mark, i) => {
          if (mark.slot !== "danger") return
          expect(mark.fill).toBe(red)
          expect(mark.left, `${mode} stack ${String(i)}`).toBeGreaterThan(stack[i - 1]?.right ?? 0)
        })
        expect(stack.filter((mark) => mark.slot === "danger").length).toBeGreaterThan(0)
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it("fills a heat grid's and a calendar's cells on the red bands", TIMEOUT, async () => {
    const { page, problems, close } = await openHeatPage(
      { browser, bundle },
      root,
      forced,
      ALARM_PAGE,
    )
    try {
      const css = await probesOf(page)
      for (const section of ["heat-grid", "heat-calendar"]) {
        await page.locator(`#${section}`).scrollIntoViewIfNeeded()
        const cells = (await cellsOf(page, section)).filter((cell) => cell.band !== "unknown")
        expect(new Set(cells.map((cell) => cell.band)).size, section).toBeGreaterThan(2)
        for (const cell of cells) {
          const band = forced ? css.canvas : css[`chart-danger-${String(cell.band)}`]
          expect(cell.fill, `${mode} ${section} band ${String(cell.band)}`).toBe(band)
        }
        const strongest = cells.find((cell) => cell.band === "1")
        if (!strongest) throw new Error(`${section} has no cell in its strongest band`)
        const x = (strongest.left + strongest.right) / 2
        const y = (strongest.top + strongest.bottom) / 2
        const ink = forced ? css.canvastext : css["chart-danger-1"]
        expect(await pixelAt(page, x, y), `${mode} ${section}`).toBe(
          await paint(page, ink, forced ? css.canvas : css.card),
        )
      }
      if (!forced) expect(css["chart-danger-1"]).toBe(css.danger)
      await keepShots(page, mode)
      expect(problems).toEqual([])
    } finally {
      await close()
    }
  })
})
