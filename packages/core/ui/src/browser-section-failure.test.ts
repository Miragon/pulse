/// <reference types="node" />
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { type Browser, chromium, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type BrowserBundle, buildBrowserBundle } from "../scripts/browser-bundle.mjs"
import { UI_MESSAGES } from "./locale/ui-messages.js"
import { contrastRatio, type Rgba } from "./testing/index.js"

/**
 * A section whose content throws on its data, on a plain page over the browser bundle (pulse-ui.js
 * and its stylesheet) in Chromium, the Playwright pin CI installs: in light, dark, high contrast
 * (`data-cd-kontrast="hoch"`) and forced colours, the section beside it keeps its figure, the
 * failure stands in the kit's status box in the section's place, its words readable on its
 * surface and its rim seen, with no Try again, the page's one h1 and the panels' h2s unchanged;
 * focus on a control in content that throws moves to the section's region. Set
 * PULSE_UI_BROWSER_SHOTS to a folder to keep a screenshot of every mode there.
 */

const ORIGIN = "http://section-failure.pulse-ui.test"
const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_UI_BROWSER_SHOTS
const WORDS = UI_MESSAGES.en.sectionState
/** What Chromium throws on `answer.now.running` for an answer without `now`. */
const THROWN = "Cannot read properties of undefined (reading 'running')"

const PAGE_JS = `
import { createElement as h, createRoot, formatCount, Panel, PanelGrid, SectionState, SectionStateGroup } from "./pulse-ui.js"

const Running = ({ answer }) => h("output", { "data-figure": "" }, formatCount(answer.now.running))
const tile = (title, answer) =>
  h(Panel, { title }, h(SectionState, { state: { data: answer }, onRetry: () => {} }, (data) => h(Running, { answer: data })))

createRoot(document.getElementById("root")).render(
  h("main", { className: "flex flex-col gap-section p-gutter" },
    h("h1", null, "Orders"),
    h(SectionStateGroup, null,
      h(PanelGrid, null, tile("Running", { now: { running: 1284 } }), tile("Odd", {})),
    ),
  ),
)
`

/** A section whose content throws once its own button expands it, beside the figure's. */
const FOCUS_PAGE_JS = `
import { createElement as h, createRoot, Panel, PanelGrid, SectionState, useState } from "./pulse-ui.js"

const Expandable = () => {
  const [expanded, setExpanded] = useState(false)
  if (expanded) throw new TypeError(${JSON.stringify(THROWN)})
  return h("button", { type: "button", onClick: () => setExpanded(true) }, "Expand")
}

createRoot(document.getElementById("root")).render(
  h("main", { className: "flex flex-col gap-section p-gutter" },
    h("h1", null, "Orders"),
    h(PanelGrid, null,
      h(Panel, { title: "Odd" }, h(SectionState, { state: { data: {} }, onRetry: () => {} }, () => h(Expandable))),
    ),
  ),
)
`

const indexHtml = (root: string) => `<!doctype html>
<html lang="en"${root}>
  <head><meta charset="utf-8" /><title>Orders</title><link rel="stylesheet" href="pulse-ui.css" /></head>
  <body><div id="root"></div><script type="module" src="page.js"></script></body>
</html>
`

const TYPES: Readonly<Record<string, string>> = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
}

interface Mode {
  /** The root's attributes. */
  readonly root: string
  readonly forced?: boolean
}

const MODES: ReadonlyArray<readonly [string, Mode]> = [
  ["light", { root: ' data-theme="light"' }],
  ["dark", { root: ' data-theme="dark"' }],
  ["high contrast", { root: ' data-theme="light" data-cd-kontrast="hoch"' }],
  ["forced colours", { root: ' data-theme="light"', forced: true }],
]

let bundle: BrowserBundle
let browser: Browser

beforeAll(async () => {
  ;[bundle, browser] = await Promise.all([buildBrowserBundle({ entries: {} }), chromium.launch()])
}, 60_000)

afterAll(async () => {
  await browser.close()
})

/** The page in a fresh context, with what went wrong on it beside React's report of the throw. */
async function open({ root, forced = false }: Mode, pageJs = PAGE_JS) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  const page = await context.newPage()
  if (forced) await page.emulateMedia({ forcedColors: "active" })
  const problems: string[] = []
  page.on("pageerror", (error) => problems.push(error.message))
  page.on("console", (message) => {
    // React reports every error a boundary catches on the console: the one expected here.
    const text = message.text()
    if (message.type() === "error" && !text.includes(THROWN)) problems.push(text)
  })
  const files: Record<string, string> = {
    ...bundle.files,
    "index.html": indexHtml(root),
    "page.js": pageJs,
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
  await page.locator(pageJs === PAGE_JS ? '[data-slot="error-state"]' : "button").waitFor()
  return { page, problems, close: () => context.close() }
}

/** A colour as Chromium paints it, its channels 0 to 1, read through a canvas (any CSS colour). */
interface Painted {
  readonly title: Rgba
  readonly hint: Rgba
  readonly icon: Rgba
  readonly surface: Rgba
  readonly ground: Rgba
  readonly edge: Rgba
  readonly rim: Rgba
  readonly text: Rgba
  readonly details: Rgba
  readonly edgeWidth: string
  readonly rimStyle: string
}

/** The failure's colours: its words and icon, its surface over the panel, its rim and edge. */
const paintedOf = (page: Page): Promise<Painted> =>
  page.locator('[data-slot="error-state"]').evaluate((box) => {
    const canvas = document.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (ctx === null) throw new Error("no canvas")
    const rgba = (css: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = css
      ctx.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data
      return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 }
    }
    /** The background an element shows, its ancestors' painted under its own. */
    const shown = (element: Element) => {
      const layers: string[] = []
      for (let at: Element | null = element; at !== null; at = at.parentElement) {
        layers.push(getComputedStyle(at).backgroundColor)
      }
      let under = { r: 1, g: 1, b: 1, a: 1 }
      for (const layer of layers.reverse()) {
        const over = rgba(layer)
        under = {
          r: over.r * over.a + under.r * (1 - over.a),
          g: over.g * over.a + under.g * (1 - over.a),
          b: over.b * over.a + under.b * (1 - over.a),
          a: 1,
        }
      }
      return under
    }
    const style = getComputedStyle(box)
    const colour = (selector: string) =>
      rgba(getComputedStyle(box.querySelector(selector) ?? box).color)
    return {
      title: colour("p"),
      hint: colour("p + div"),
      icon: colour("svg"),
      surface: shown(box),
      ground: shown(box.parentElement ?? box),
      edge: rgba(style.borderLeftColor),
      rim: rgba(style.borderTopColor),
      text: rgba(getComputedStyle(document.body).color),
      details: colour("details pre"),
      edgeWidth: style.borderLeftWidth,
      rimStyle: style.borderTopStyle,
    }
  })

const same = (a: Rgba, b: Rgba) =>
  [a.r - b.r, a.g - b.g, a.b - b.b].every((channel) => Math.abs(channel) < 0.01)

describe("a section whose content throws, on a page over the browser bundle", () => {
  it.each(MODES)(
    "fails alone, its failure readable and framed: %s",
    TIMEOUT,
    async (name, mode) => {
      const { page, problems, close } = await open(mode)
      try {
        expect(await page.locator("[data-figure]").allInnerTexts()).toEqual(["1,284"])
        const odd = page.getByRole("region", { name: "Odd" })
        expect(await odd.locator('[data-slot="section-state"]').getAttribute("data-state")).toBe(
          "error",
        )
        const box = odd.locator('[data-slot="error-state"]')
        expect(await box.locator("p").first().innerText()).toBe(WORDS.renderFailed)
        expect(await box.innerText()).toContain(WORDS.renderFailedHint)
        await box.locator("summary").click()
        expect(await box.locator("details pre").innerText()).toBe(THROWN)
        expect(await page.getByRole("button").count()).toBe(0)
        expect(await page.locator("h1").allInnerTexts()).toEqual(["Orders"])
        expect(await page.locator("h2").allInnerTexts()).toEqual(["Running", "Odd"])

        const painted = await paintedOf(page)
        expect(painted.edgeWidth, name).toBe("4px")
        expect(painted.rimStyle, name).toBe("solid")
        if (mode.forced === true) {
          // Forced colours: every word, the icon, the rim and the edge in the system's text colour.
          const parts = [painted.title, painted.hint, painted.details, painted.icon]
          for (const part of [...parts, painted.rim, painted.edge]) {
            expect(same(part, painted.text), name).toBe(true)
          }
        } else {
          for (const words of [painted.title, painted.hint]) {
            expect(contrastRatio(words, painted.surface), name).toBeGreaterThanOrEqual(4.5)
          }
          expect(contrastRatio(painted.icon, painted.surface), name).toBeGreaterThanOrEqual(3)
          expect(contrastRatio(painted.edge, painted.ground), name).toBeGreaterThanOrEqual(3)
        }
        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true })
          await page.screenshot({
            path: join(SHOTS, `section-failure-${name.replace(/ /g, "-")}.png`),
          })
        }
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )

  it(
    "moves focus from a control in content that throws to the section's region",
    TIMEOUT,
    async () => {
      const { page, problems, close } = await open({ root: ' data-theme="light"' }, FOCUS_PAGE_JS)
      try {
        const expand = page.getByRole("button", { name: "Expand" })
        await expand.focus()
        await page.keyboard.press("Enter")
        const odd = page.getByRole("region", { name: "Odd" })
        await odd.locator('[data-slot="error-state"]').waitFor()
        const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-slot"))
        expect(focused).toBe("section-state")
        expect(
          await odd
            .locator('[data-slot="section-state"]')
            .evaluate((region) => region === document.activeElement),
        ).toBe(true)
        expect(problems).toEqual([])
      } finally {
        await close()
      }
    },
  )
})
