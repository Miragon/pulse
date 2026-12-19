import AxeBuilder from "@axe-core/playwright"
import { expect, test, type FrameLocator, type Locator, type Page } from "@playwright/test"
import { themeStylesheets } from "@miragon/pulse-ui/testing"
import { SERVED_FONT_PATH } from "@miragon/pulse-widget-shell/server"
import {
  BROKEN_ENGINE,
  ENGINE_CONTROL_ENV,
  HEALTHY_ENGINE,
  REALISTIC_ENGINE,
  REALISTIC_HOST_ENV,
} from "./engines.js"

/**
 * Host-simulation gate for the built widget bundle (see test-host/README.md).
 *
 * Every scenario renders the view document the server ACTUALLY serves
 * (`resources/read` of `ui://views/<tool>.html` from the real `createApp`,
 * embedding `dist/mcp-app.{js,css}`) in a sandboxed srcdoc iframe, behind a
 * minimal SEP-1865 host whose tool calls go to that same server. The
 * rendering tool is the real `engine_open_cockpit` against a stub engine,
 * opened on the route a scenario names, so the view receives the real
 * structuredContent and data shape.
 *
 * Scenarios titled "pinned …" assert the CURRENT behaviour of a known defect
 * that lives outside this repo's fix scope; each names its issue. When the
 * fix lands, the pin fails on purpose. Flip it to the expected behaviour
 * stated in its assertion message.
 */

const RENDER_TOOL = "engine_open_cockpit"
/** The cockpit opened on its engine-wide jobs (the stub's twelve failed jobs). */
const JOBS_ARGS = { engine: HEALTHY_ENGINE, view: "jobs" }
/**
 * How long every re-execution count waits after the last lifecycle event
 * (delivery, recovered render), so a duplicate call lands before the check.
 * The view re-runs its tool only on an OBSERVED stripped result, never on a
 * timer, so nothing may fire in this window.
 */
const OUTLAST_MS = 3_500
const HOST_THEME_ISSUE = "https://github.com/Miragon/pulse/issues/339"
/** The view frame's English chrome (widget-shell's kit labels). */
const CHROME = {
  loading: "Loading view…",
  cancelled: "Cancelled. Ask in the chat to open this view again.",
  retry: "Try again",
  enterFullscreen: "Fullscreen",
  exitFullscreen: "Exit fullscreen",
  /** The quiet line over a payload the view loaded itself ("Reloaded at 2:32 PM"). */
  reloadedAt: /^Reloaded at \d{1,2}:\d{2}/,
}

/**
 * The Miragon corporate-design tokens as pulse-ui vendors them
 * (`--cd-blau: #335DE5` …), colour values only, from the top-level `:root`
 * (the dark and high-contrast scopes switch only under `data-cd-theme` and
 * `data-cd-kontrast`): the drift guard's reference for what the BUILT
 * stylesheet must carry.
 */
function vendoredColourTokens(): [string, string][] {
  const [css] = themeStylesheets()
  const rootStart = css.indexOf(":root {")
  const root = css.slice(rootStart, css.indexOf("\n}", rootStart))
  return [...root.matchAll(/(--cd-[\w-]+):\s*(#[0-9a-fA-F]{3,8});/g)].map(([, name, value]) => [
    name,
    value,
  ])
}

interface HostLog {
  initializeRequested: boolean
  initialized: boolean
  /** Host Date.now() when the view sent `initialized`; the result is held `resultDelayMs` from here. */
  initializedAt: number | null
  delivered: "result" | "cancelled" | null
  originalResult: { isError?: boolean; content?: { type: string; text?: string }[] } | null
  toolCalls: { name: string; arguments: Record<string, unknown> }[]
  displayModeRequests: string[]
  sizeChanges: { width?: number; height?: number; at: number }[]
  methods: string[]
  errors: string[]
}

interface Scenario {
  /** The view-bound tool the "model" invoked (default: {@link RENDER_TOOL}). */
  tool?: string
  /** The host page's deployment env var (default: `HOST_SIM_URL`). */
  hostEnv?: string
  args?: Record<string, unknown>
  structuredContent?: "keep" | "strip"
  resultDelayMs?: number
  cancel?: boolean
  theme?: "light" | "dark"
  /** hostContext.locale (the host sim's default: en-US). */
  locale?: string
  /** The host's SEP-1865 `--font-sans` style variable. */
  fontSans?: string
  /** hostContext.containerDimensions.maxHeight. */
  maxHeight?: number
  displayModes?: string[]
  /** Answer `ui/initialize` this many ms late (a slow handshake). */
  initDelayMs?: number
  /** Build the frame's CSP without the resource's resourceDomains (a host that ignores them). */
  ignoreResourceDomains?: boolean
  /** The frame's width in px (the host sim's default: 960). */
  width?: number
}

async function openView(page: Page, scenario: Scenario = {}): Promise<FrameLocator> {
  const hostEnv = scenario.hostEnv ?? "HOST_SIM_URL"
  const base = process.env[hostEnv]
  if (!base) throw new Error(`${hostEnv} is unset. Run via \`playwright test -c test-host\``)
  const query = new URLSearchParams({
    tool: scenario.tool ?? RENDER_TOOL,
    args: JSON.stringify(scenario.args ?? { engine: HEALTHY_ENGINE }),
    structuredContent: scenario.structuredContent ?? "keep",
    resultDelayMs: String(scenario.resultDelayMs ?? 0),
    theme: scenario.theme ?? "light",
  })
  if (scenario.cancel) query.set("cancel", "1")
  if (scenario.locale) query.set("locale", scenario.locale)
  if (scenario.fontSans) query.set("fontSans", scenario.fontSans)
  if (scenario.maxHeight !== undefined) query.set("maxHeight", String(scenario.maxHeight))
  if (scenario.displayModes) query.set("displayModes", scenario.displayModes.join(","))
  if (scenario.initDelayMs) query.set("initDelayMs", String(scenario.initDelayMs))
  if (scenario.ignoreResourceDomains) query.set("resourceDomains", "ignore")
  if (scenario.width) query.set("width", String(scenario.width))
  await page.goto(`${base}/?${query.toString()}`)
  return page.frameLocator("#app")
}

/**
 * The stub engine's scenario control (stub-engine.ts): `hold` makes its
 * answers to the search `term` wait, `release` sends them.
 */
async function engineControl(action: "hold" | "release", term: string): Promise<void> {
  const base = process.env[ENGINE_CONTROL_ENV]
  if (!base)
    throw new Error(`${ENGINE_CONTROL_ENV} is unset. Run via \`playwright test -c test-host\``)
  const query = new URLSearchParams({ term })
  const res = await fetch(`${base}/__control/${action}?${query.toString()}`, { method: "POST" })
  expect(res.ok, `stub engine ${action} "${term}"`).toBe(true)
}

async function hostLog(page: Page): Promise<HostLog> {
  return await page.evaluate(() => (window as unknown as { __hostLog: HostLog }).__hostLog)
}

/** tools/call requests the VIEW sent for the rendering tool: re-executions. */
async function reExecutions(page: Page): Promise<HostLog["toolCalls"]> {
  return (await hostLog(page)).toolCalls.filter((c) => c.name === RENDER_TOOL)
}

async function waitForDelivery(page: Page, expected: HostLog["delivered"]): Promise<void> {
  await expect.poll(async () => (await hostLog(page)).delivered, { timeout: 15_000 }).toBe(expected)
}

/** Console errors + uncaught exceptions of the page AND the view frame. */
function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text())
  })
  page.on("pageerror", (err) => errors.push(err.message))
  return errors
}

const DEFINITIONS_TABLE =
  "Deployed process definitions with running instances, jobs without retries and incidents"

function definitionsTable(app: FrameLocator): Locator {
  return app.getByRole("table", { name: DEFINITIONS_TABLE })
}

function germanDefinitionsTable(app: FrameLocator): Locator {
  return app.getByRole("table", {
    name: "Bereitgestellte Prozessdefinitionen mit laufenden Instanzen, Jobs ohne Versuche und Incidents",
  })
}

const STUB_DEFINITIONS = ["Customer Onboarding", "Invoice Receipt", "Order Fulfillment"]

/**
 * The stub's three definitions in `table`, issues then running instances first (the stub's
 * order): inline exactly the `shown` rows the host's budget leaves room for under the cockpit's
 * head (#396), and a cut list says how many of the three in its footer row (`shownLine`).
 *
 * Under the compact look (28 px heads, 28 px rows with their 24 px row actions; the cockpit's
 * 40 px head and the view's 40 px bar from edge to edge, each route's content in the 12 px
 * gutter, the section's heading on the 13 px chrome step) the overview with all three rows is
 * 448 px high at 960 px and at the inline width of 760 px, English and German alike: the
 * unstated budget (fitted as 600 px) fits all three, with 152 px to spare. A host that adds a
 * line above the view (a recovered render's "Reloaded at", the fullscreen toggle's bar) adds
 * 40 px: all three still fit (488 px). Under that line one row and the 44 px footer row are
 * 476 px and two rows and the footer 504 px, more than all three without a footer, so a 482 px
 * budget fits exactly one, 6 px either side of what one and all three need.
 * Where even one row would not fit (a 220 px budget) the fit cuts nothing and the view scrolls
 * instead, and fullscreen fits nothing.
 */
async function expectDefinitions(
  table: Locator,
  shown: 1 | 2 | 3,
  shownLine: (shown: number) => string,
): Promise<void> {
  await expect(table).toBeVisible({ timeout: 15_000 })
  const rows = table.getByRole("row")
  const cut = shown < STUB_DEFINITIONS.length
  // The head, the rows and, in a cut list, its footer row.
  await expect(rows).toHaveCount(shown + 1 + (cut ? 1 : 0))
  for (const [index, name] of STUB_DEFINITIONS.slice(0, shown).entries()) {
    await expect(rows.nth(index + 1)).toContainText(name)
  }
  if (cut) await expect(rows.last()).toContainText(shownLine(shown))
  else await expect(table.locator("tfoot")).toHaveCount(0)
}

/** The cockpit's overview in English: the definitions as {@link expectDefinitions} says. */
async function expectOverview(app: FrameLocator, shown: 1 | 2 | 3 = 3): Promise<void> {
  await expectDefinitions(definitionsTable(app), shown, (count) => `${count} of 3 shown`)
  await expect(app.getByText("3 deployed · counts span all versions")).toBeVisible()
}

/** The same in German. */
async function expectGermanOverview(app: FrameLocator, shown: 1 | 2 | 3 = 3): Promise<void> {
  await expectDefinitions(germanDefinitionsTable(app), shown, (count) => `${count} von 3 angezeigt`)
  await expect(app.getByText("3 bereitgestellt · Zahlen über alle Versionen")).toBeVisible()
}

/**
 * A budget that fits exactly one of the overview's three rows at 960 px under the fullscreen
 * toggle's bar, 6 px either side.
 */
const ONE_DEFINITION_BUDGET = 482

const STUB_JOBS = [
  "Card declined",
  "Card expired",
  "Billing address unknown",
  "Insufficient funds",
  "Issuer unavailable, try again later",
  "Limit exceeded",
  "Card blocked",
  "Currency not supported",
  "Gateway timeout",
  "Fraud check failed",
  "Security code mismatch",
  "Account closed",
  "Risk score too high",
  "Bank holiday",
  "Invalid IBAN",
  "Duplicate payment",
]

/**
 * The cockpit's jobs route rendered the stub engine's sixteen failed jobs, the first job first:
 * inline exactly the `shown` rows the host's budget leaves room for under the cockpit's head
 * and the scope's segments (#396), and the count line says how many of the sixteen. Under the
 * compact look (28 px rows with their 24 px row actions, ids in one line, the cockpit's 40 px
 * head, the view's 40 px bar and the 36 px toolbar of its scope from edge to edge, the 28 px
 * table head, the content in the 12 px gutter) a 600 px budget (and the unstated one, fitted as
 * 600 px) leaves room for thirteen at 960 px and at 760 px (584 px with the Load more button; a
 * fourteenth row would need 12 px more); 800 px fits all sixteen (660 px). A head section shows
 * no trail inline, so the head is the only row above the view.
 */
async function expectJobs(app: FrameLocator, shown: 13 | 16) {
  const region = app.getByRole("region", { name: "Jobs", exact: true })
  await expect(region).toBeVisible({ timeout: 15_000 })
  await expect(region.getByRole("row")).toHaveCount(shown + 1)
  for (const message of STUB_JOBS.slice(0, shown)) {
    await expect(region.getByText(message)).toBeVisible()
  }
  await expect(app.getByText(`Showing ${shown} of ${STUB_JOBS.length} jobs`)).toBeVisible()
}

/** Relative luminance (0 = black, 1 = white) of an element's computed color property. */
async function luminance(
  locator: Locator,
  property: "color" | "backgroundColor" | "stroke" | "fill" = "color",
): Promise<number> {
  return await locator.evaluate((el, prop) => {
    // A canvas normalizes any CSS color syntax (oklch, color-mix …) to sRGB.
    const ctx = document.createElement("canvas").getContext("2d")!
    ctx.fillStyle = getComputedStyle(el)[prop]
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  }, property)
}

const textLuminance = (locator: Locator) => luminance(locator)

/** The document theme on every channel the CSS, the host and native controls read. */
async function documentTheme(app: FrameLocator) {
  return await app.locator("html").evaluate((html) => ({
    dark: html.classList.contains("dark"),
    dataTheme: html.getAttribute("data-theme"),
    colorScheme: getComputedStyle(html).colorScheme,
  }))
}

type Srgb = [number, number, number]

/** WCAG relative luminance of sRGB bytes. */
function relativeLuminance([r, g, b]: Srgb): number {
  const linear = (c: number) => {
    const x = c / 255
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG contrast of two opaque colours. */
function contrast(a: Srgb, b: Srgb): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * What the BPMN canvas paints, as the browser computes it (sRGB bytes): its paper, bpmn-js's
 * flows, their arrowheads (a marker in the SVG's defs), the start event and the labels, bpmn.io's
 * link and the zoom bar beside it, with pulse-ui's ground and text where the canvas sits.
 */
async function canvasColours(canvas: Locator) {
  return await canvas.evaluate((svg) => {
    const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
    const bytes = (value: string): [number, number, number] => {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = value
      pen.fillRect(0, 0, 1, 1)
      const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
      return [r, g, b]
    }
    const paper = svg.closest("[data-slot='bpmn-canvas']")!
    const frame = paper.parentElement!
    const role = (name: string) => {
      const probe = document.createElement("i")
      probe.style.color = `var(${name})`
      frame.append(probe)
      const value = getComputedStyle(probe).color
      probe.remove()
      return bytes(value)
    }
    const style = (el: Element | null) => getComputedStyle(el!)
    const flow = svg.querySelector(".djs-connection .djs-visual > path")!
    const arrowId = /url\("?#([^")]+)"?\)/.exec(style(flow).markerEnd)?.[1] ?? ""
    const start = svg.querySelector('[data-element-id="StartEvent_received"] .djs-visual > circle')
    const zoom = frame.querySelector('[data-slot="bpmn-zoom-controls"]')!
    return {
      paper: bytes(style(paper).backgroundColor),
      ground: role("--background"),
      text: role("--foreground"),
      flow: bytes(style(flow).stroke),
      arrowhead: bytes(style(svg.querySelector(`[id="${arrowId}"] path`)).fill),
      startStroke: bytes(style(start).stroke),
      startFill: bytes(style(start).fill),
      label: bytes(style(svg.querySelector("text.djs-label")).fill),
      credit: bytes(style(frame.querySelector(".bjs-powered-by")).color),
      zoomBar: bytes(style(zoom).backgroundColor),
      zoomIcon: bytes(style(zoom.querySelector("svg")).color),
    }
  })
}

/** A role of pulse-ui as the browser computes it beside `locator`, in its mode scope. */
async function roleColour(locator: Locator, name: string): Promise<Srgb> {
  return await locator.evaluate((el, variable) => {
    const probe = document.createElement("i")
    probe.style.color = `var(${variable})`
    el.parentElement!.append(probe)
    const value = getComputedStyle(probe).color
    probe.remove()
    const pen = document.createElement("canvas").getContext("2d")!
    pen.fillStyle = value
    pen.fillRect(0, 0, 1, 1)
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
    return [r, g, b] as [number, number, number]
  }, name)
}

/** sRGB bytes of a computed colour property of `locator`. */
async function colourOf(
  locator: Locator,
  property: "fill" | "stroke" | "color" | "backgroundColor" | "outlineColor",
): Promise<Srgb> {
  return await locator.evaluate((el, prop) => {
    const pen = document.createElement("canvas").getContext("2d")!
    pen.fillStyle = getComputedStyle(el)[prop]
    pen.fillRect(0, 0, 1, 1)
    const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
    return [r, g, b] as [number, number, number]
  }, property)
}

/** The system colours as the browser computes them beside `locator`, a probe left unforced. */
async function systemColours(
  locator: Locator,
): Promise<Record<"Canvas" | "CanvasText" | "Highlight" | "LinkText", string>> {
  return await locator.evaluate((el) => {
    const of = (keyword: string) => {
      const probe = document.createElement("i")
      probe.style.forcedColorAdjust = "none"
      probe.style.color = keyword
      el.append(probe)
      const value = getComputedStyle(probe).color
      probe.remove()
      return value
    }
    return {
      Canvas: of("Canvas"),
      CanvasText: of("CanvasText"),
      Highlight: of("Highlight"),
      LinkText: of("LinkText"),
    }
  })
}

type ComputedProperty =
  | "backgroundColor"
  | "borderTopColor"
  | "borderTopWidth"
  | "boxShadow"
  | "color"
  | "fill"
  | "stroke"
  | "strokeWidth"

/** Computed properties of several elements, as the browser resolves them, by name. */
async function computedOf<K extends string>(
  reads: Record<K, [Locator, ComputedProperty]>,
): Promise<Record<K, string>> {
  const entries = await Promise.all(
    Object.entries<[Locator, ComputedProperty]>(reads).map(
      async ([name, [locator, property]]) =>
        [name, await locator.evaluate((el, prop) => getComputedStyle(el)[prop], property)] as const,
    ),
  )
  return Object.fromEntries(entries) as Record<K, string>
}

/** The last height the view reported to the host (the ext-apps `App`'s auto-resize). */
async function reportedHeight(page: Page): Promise<number> {
  return (await hostLog(page)).sizeChanges.at(-1)?.height ?? Number.NaN
}

/**
 * The height the view reported for what it renders NOW. The `App`'s
 * auto-resize reports one frame after a resize (ResizeObserver → rAF →
 * postMessage), so right after the content became visible the last report can
 * still be an earlier state's (the view's loading state), which would
 * satisfy any "small enough" bound by itself. Measure the document
 * exactly as the auto-resize does (`<html>` at max-content, rounded up) and
 * wait until the last report equals it.
 */
async function settledHeight(page: Page, app: FrameLocator): Promise<number> {
  const measured = () =>
    app.locator("html").evaluate((html) => {
      const saved = html.style.height
      html.style.height = "max-content"
      const height = Math.ceil(html.getBoundingClientRect().height)
      html.style.height = saved
      return height
    })
  let settled = Number.NaN
  await expect
    .poll(async () => {
      settled = await reportedHeight(page)
      return settled === (await measured())
    })
    .toBe(true)
  return settled
}

type DomNode = { nodeId: number; children?: DomNode[]; contentDocument?: DomNode }

/**
 * The fonts Chromium actually drew the text directly inside `locator` with
 * (CDP `CSS.getPlatformFontsForNode`), not the computed stack, which names
 * Geist first whether or not it loaded. The srcdoc view shares the page's
 * CDP session, so the probe pierces into the frame's document.
 */
async function renderedFonts(page: Page, locator: Locator): Promise<string[]> {
  const probe = `font-probe-${Math.random().toString(36).slice(2)}`
  await locator.evaluate((el, id) => el.setAttribute("data-font-probe", id), probe)
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send("DOM.enable")
    await cdp.send("CSS.enable")
    const { root } = (await cdp.send("DOM.getDocument", { depth: -1, pierce: true })) as {
      root: DomNode
    }
    const viewDocument = (node: DomNode): DomNode | undefined =>
      node.contentDocument ?? node.children?.map(viewDocument).find(Boolean)
    const view = viewDocument(root)
    if (!view) throw new Error("the view frame's document is not in the page's DOM tree")
    const { nodeId } = await cdp.send("DOM.querySelector", {
      nodeId: view.nodeId,
      selector: `[data-font-probe="${probe}"]`,
    })
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId })
    return fonts.map((font) => font.familyName)
  } finally {
    await cdp.detach()
  }
}

/** The view's Geist faces by family, with their load status (`loaded`, `error`, …). */
async function servedFaces(app: FrameLocator): Promise<Record<string, string>> {
  return await app
    .locator("html")
    .evaluate(() =>
      Object.fromEntries(
        [...document.fonts]
          .filter((face) => face.family.replaceAll('"', "").startsWith("Geist"))
          .map((face) => [face.family.replaceAll('"', ""), face.status]),
      ),
    )
}

/** Font loads the view sends to the server's font route, recorded from now on. */
function fontRequests(page: Page): string[] {
  const urls: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith(`${SERVED_FONT_PATH}/`)) urls.push(request.url())
  })
  return urls
}

/** What a font swap could move: the list's box, its first row, the document's overflow. */
async function listLayout(page: Page, app: FrameLocator) {
  const table = definitionsTable(app)
  const box = await table.boundingBox()
  const row = await table.getByRole("row").nth(1).boundingBox()
  const overflow = await app.locator("html").evaluate((html) => html.scrollWidth - html.clientWidth)
  return { table: box!, row: row!, overflow, reported: await settledHeight(page, app) }
}

/**
 * Shows every one-line NamedId of the view whole (its floor, `--named-id-floor`, at its text), so a
 * font probe reads the id's own glyphs, not the ellipsis a cut line draws in the line's font.
 */
async function wholeIdLines(app: FrameLocator): Promise<void> {
  await app
    .locator("body")
    .evaluate((body) =>
      body
        .querySelectorAll<HTMLElement>("[data-named-id='inline']")
        .forEach((line) => line.style.setProperty("--named-id-floor", "max-content")),
    )
}

/** `actual` within `tolerance` (a share, e.g. 0.05) of `expected`. */
function expectWithin(actual: number, expected: number, tolerance: number, label: string): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} vs ${expected}`).toBeLessThanOrEqual(
    expected * tolerance,
  )
}

test.describe("real engine view (engine_open_cockpit, the overview)", () => {
  test("compliant host (structuredContent kept): renders from the notification, never re-executes", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const app = await openView(page)

    await expectOverview(app)
    // The tool's own view, picked by the name the document's prelude sets.
    // The server never titles a view (#322 U3): the widget's own heading is
    // the view's one title, in the host's language.
    await expect(app.getByRole("heading", { name: "All processes", exact: true })).toHaveCount(1)
    // Harness self-checks: the frame runs the served document
    // (its inline view config) with the view's name from the prelude,
    // sandboxed to an opaque origin, under the host's CSP (the first element
    // of <head>, ahead of every script).
    expect(
      await app.locator("html").evaluate(() => ({
        viewConfig: "__pulseViewConfig" in globalThis,
        view: (globalThis as { __pulseView?: unknown }).__pulseView,
        origin: window.origin,
        csp: document.head.firstElementChild?.getAttribute("http-equiv") ?? null,
      })),
    ).toEqual({
      viewConfig: true,
      view: RENDER_TOOL,
      origin: "null",
      csp: "Content-Security-Policy",
    })
    await waitForDelivery(page, "result")
    // Outlast the re-execution window: a conforming host never triggers a re-run.
    await page.waitForTimeout(OUTLAST_MS)

    const log = await hostLog(page)
    expect(await reExecutions(page)).toHaveLength(0)
    // The chat's own answer carries no "Reloaded at" line.
    await expect(app.getByText(CHROME.reloadedAt)).toHaveCount(0)
    // The provider stack works in the real bundle: the `App`'s auto-resize
    // reports the rendered height to the host.
    expect(await settledHeight(page, app)).toBeGreaterThan(200)
    expect(log.errors).toEqual([])
    // Nothing the served document needs is blocked by its own declared CSP,
    // and nothing throws …
    expect(errors).toEqual([])
    // … and that CSP is in force, so the empty list measured something: a
    // load it does not allow is refused (and logged, after the check above).
    expect(
      await app.locator("html").evaluate(
        () =>
          new Promise<string | null>((resolve) => {
            document.addEventListener(
              "securitypolicyviolation",
              (event) => resolve(event.effectiveDirective),
              { once: true },
            )
            new Image().src = "https://csp-probe.invalid/pixel.png"
            setTimeout(() => resolve(null), 2_000)
          }),
      ),
    ).toBe("img-src")
  })

  test("in-widget query: the server-side search refetches through the app-only feed", async ({
    page,
  }) => {
    // The path the vite `dedupe` (VIEW_BUNDLE_DEDUPE, CLAUDE.md invariant 4) protects: the
    // widget package's useToolQuery must see the shell's CallToolContext, or
    // every in-widget query hangs on its skeleton. The cockpit opens on the
    // realistic engine's instance list (160 instances, business keys to search).
    const app = await openView(page, {
      hostEnv: REALISTIC_HOST_ENV,
      args: { engine: REALISTIC_ENGINE, view: "process-instances" },
    })
    const rows = app.locator("tbody > tr")
    await expect(rows.first()).toBeVisible({ timeout: 15_000 })

    // Named by the placeholder's words, never the kit's generic "Filter".
    const search = app.getByRole("searchbox", { name: "Search instances by business key or ID" })
    const before = await rows.count()
    // The stub engine holds its answer to this search until the in-flight
    // state has been looked at: no timing window to race.
    const term = "CUST-120"
    await engineControl("hold", term)
    try {
      await search.fill(term)

      // While the search is in flight the list stays mounted with the
      // previous rows, and the operator keeps typing into the same, still
      // focused box (#341 N123) …
      const searched = async () =>
        (await hostLog(page)).toolCalls.some(
          (c) => c.name === "engine_process_instances_data" && c.arguments.search === term,
        )
      await expect.poll(searched, { timeout: 15_000 }).toBe(true)
      await expect(search).toBeFocused()
      await expect(search).toHaveValue(term)
      await expect(rows).toHaveCount(before)
      // … and SHOWS that they are not its answer yet: the rows are marked (an
      // info bar, no dimming) and busy, "Updating…" is visible, and no
      // "Showing … of" sits beside the new search.
      await expect(app.locator("[data-stale]")).toHaveAttribute("aria-busy", "true")
      await expect(app.locator('[data-stale] > [data-tone="info"]')).toHaveCount(1)
      await expect(app.getByText("Updating…")).toBeVisible()
      await expect(app.getByText(/Showing \d+ of/)).toHaveCount(0)
    } finally {
      await engineControl("release", term)
    }

    // Only the matching rows remain: every business key holds the term.
    await expect(app.locator("[data-stale]")).toHaveCount(0)
    await expect.poll(async () => (await rows.allTextContents()).length).toBeGreaterThan(0)
    await expect
      .poll(async () => (await rows.allTextContents()).every((text) => text.includes(term)))
      .toBe(true)
    // The count line states the filtered total, never the unfiltered one: the realistic engine
    // holds five CUST-120… business keys, and it counts the rows on screen.
    const countLine = app.getByText(/^Showing \d+ of 5 instances$/)
    await expect(countLine).toBeVisible()
    await expect
      .poll(
        async () =>
          (await countLine.textContent()) === `Showing ${await rows.count()} of 5 instances`,
      )
      .toBe(true)
    const feedCalls = (await hostLog(page)).toolCalls.filter(
      (c) => c.name === "engine_process_instances_data",
    )
    expect(feedCalls.at(-1)?.arguments).toMatchObject({ engine: REALISTIC_ENGINE, search: term })
  })

  test("stripping host (claude.ai behaviour): recovers via exactly one re-execution with the invocation's arguments", async ({
    page,
  }) => {
    const app = await openView(page, { structuredContent: "strip" })

    // With the "Reloaded at" line above it the view (488 px) still fits all three rows into the
    // unstated budget.
    await expectOverview(app)
    // The view loaded these figures itself, so they can differ from the
    // chat's answer: the frame's "Reloaded at" line says so.
    await expect(app.getByText(CHROME.reloadedAt)).toBeVisible()
    // The recovered render is the last event: a second recovery would land
    // inside this window.
    await page.waitForTimeout(OUTLAST_MS)
    expect(await reExecutions(page)).toEqual([
      { name: RENDER_TOOL, arguments: { engine: HEALTHY_ENGINE } },
    ])
  })

  test("a slow tool on a compliant host is never re-executed: the view waits for the host's result", async ({
    page,
  }) => {
    // The host holds the result for seconds: the check below runs at a
    // fixed point on the HOST's clock, so Playwright's poll lag cannot push
    // it past the delivery.
    const checkAfterMs = 3_000
    const app = await openView(page, { resultDelayMs: checkAfterMs + 3_500 })

    // The host is still running the tool: the view keeps waiting (the call
    // observer saw no stripped result) instead of loading the view itself.
    await expect(app.getByText(CHROME.loading)).toBeVisible({ timeout: 15_000 })
    const { initializedAt } = await hostLog(page)
    expect(initializedAt).not.toBeNull()
    await page.waitForFunction((at) => Date.now() >= at, (initializedAt ?? 0) + checkAfterMs)
    expect((await hostLog(page)).delivered).toBeNull()
    expect(await reExecutions(page)).toHaveLength(0)
    await expect(definitionsTable(app)).toHaveCount(0)

    // Rendered from the host's late delivery, once.
    await waitForDelivery(page, "result")
    await expectOverview(app)
    // The delivery is the last event; outlast a call it could cause.
    await page.waitForTimeout(OUTLAST_MS)
    await expect(definitionsTable(app)).toHaveCount(1)
    expect(await reExecutions(page)).toHaveLength(0)
    // The host's own answer: no "Reloaded at" line, which marks a payload
    // the view loaded itself.
    await expect(app.getByText(CHROME.reloadedAt)).toHaveCount(0)
  })

  test("a tool error is never re-executed: the error state with a retry replaces the skeleton", async ({
    page,
  }) => {
    const app = await openView(page, { args: { engine: BROKEN_ENGINE } })
    // The kit's words for the engine's 503 (describeError, U1): what
    // happened and what to do; the raw engine text only under "Details".
    const described = app.getByRole("heading", {
      name: `Engine ${BROKEN_ENGINE} is unreachable (HTTP 503)`,
    })

    await waitForDelivery(page, "result")
    const log = await hostLog(page)
    // A genuine isError result from the real server (engine 503).
    expect(log.originalResult?.isError).toBe(true)
    // Outlast the window twice over: a recovery that fired on an error
    // result would show as a re-execution.
    await page.waitForTimeout(2 * OUTLAST_MS)

    expect(await reExecutions(page)).toHaveLength(0)
    await expect(described).toBeVisible()
    await expect(
      app.getByText("Check that the engine is running, or pick another engine."),
    ).toBeVisible()
    const raw = app.getByText(/^\[503 ProcessEngineException\] Engine is shutting down/)
    await expect(raw).toBeHidden()
    await app.getByText("Details", { exact: true }).click()
    await expect(raw).toBeVisible()
    await expect(app.getByText("Loading view…")).toHaveCount(0)
    await expect(definitionsTable(app)).toHaveCount(0)

    // The retry is the user's: one call with the invocation's arguments, and
    // the engine still down brings the error state back, not a skeleton.
    await app.getByRole("button", { name: CHROME.retry }).click()
    await expect
      .poll(() => reExecutions(page))
      .toEqual([{ name: RENDER_TOOL, arguments: { engine: BROKEN_ENGINE } }])
    await expect(described).toBeVisible()
    await page.waitForTimeout(OUTLAST_MS)
    expect(await reExecutions(page)).toHaveLength(1)
  })

  test("cancelled call: shows the cancellation and never re-executes", async ({ page }) => {
    const app = await openView(page, { cancel: true })

    await waitForDelivery(page, "cancelled")
    await expect(app.getByText(CHROME.cancelled)).toBeVisible()
    await page.waitForTimeout(OUTLAST_MS)
    expect(await reExecutions(page)).toHaveLength(0)
    await expect(app.getByText(CHROME.cancelled)).toBeVisible()
  })

  test("dark host on a dark OS: dark theme tokens (light text)", async ({ page }) => {
    // The control for the pin below: proves the luminance probe sees dark mode.
    await page.emulateMedia({ colorScheme: "dark" })
    const app = await openView(page, { theme: "dark" })

    await expectOverview(app)
    expect(await textLuminance(definitionsTable(app).getByRole("row").nth(2))).toBeGreaterThan(0.5)
  })

  test(
    "dark host on a light OS: the host theme wins on every channel (#339, K41)",
    { annotation: { type: "issue", description: HOST_THEME_ISSUE } },
    async ({ page }, testInfo) => {
      const app = await openView(page, { theme: "dark" })

      await expectOverview(app)
      await testInfo.attach("dark-host-light-os", {
        body: await page.screenshot(),
        contentType: "image/png",
      })
      // One effective theme drives the tokens (`.dark`), what the host reads
      // (`data-theme`) and native controls (`color-scheme`) …
      expect(await documentTheme(app)).toEqual({
        dark: true,
        dataTheme: "dark",
        colorScheme: "dark",
      })
      // … so the text is light on the host's dark canvas, the view's title included.
      expect(await textLuminance(definitionsTable(app).getByRole("row").nth(2))).toBeGreaterThan(
        0.5,
      )
      expect(
        await textLuminance(app.getByRole("heading", { name: "All processes" }).first()),
      ).toBeGreaterThan(0.5)
    },
  )

  test("light host on a dark OS: the host theme wins the other way too", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" })
    const app = await openView(page, { theme: "light" })

    await expectOverview(app)
    expect(await documentTheme(app)).toEqual({
      dark: false,
      dataTheme: "light",
      colorScheme: "light",
    })
    expect(await textLuminance(definitionsTable(app).getByRole("row").nth(2))).toBeLessThan(0.5)
  })

  test("host without fullscreen: no Fullscreen button (the view gates it on availableDisplayModes)", async ({
    page,
  }) => {
    for (const displayModes of [["inline"], undefined]) {
      const app = await openView(page, { displayModes })

      await expectOverview(app)
      // The view itself stays.
      await expect(app.getByRole("heading", { name: "All processes" }).first()).toBeVisible()
      await expect(app.getByRole("button", { name: CHROME.enterFullscreen })).toHaveCount(0)
      expect((await hostLog(page)).displayModeRequests).toEqual([])
    }
  })

  test("host locale de-DE: a German view (#339)", async ({ page }) => {
    // The host's locale decides the view's language.
    const app = await openView(page, {
      locale: "de-DE",
      displayModes: ["inline", "fullscreen"],
      maxHeight: ONE_DEFINITION_BUDGET,
    })

    // The budget leaves room for one of the three (#396): the head, its row and the footer row
    // that says so in German.
    await expectGermanOverview(app, 1)
    // One German title and no English toolbar title over it: the server
    // never titles a view (#322 U3).
    await expect(app.getByRole("heading", { name: "Alle Prozesse", exact: true })).toHaveCount(1)
    await expect(app.getByRole("heading", { name: /All processes/i })).toHaveCount(0)
    // The view chrome (the frame's toolbar) follows the same locale.
    await expect(app.getByRole("button", { name: "Vollbild" })).toBeVisible()
    expect(await app.locator("html").getAttribute("lang")).toBe("de")
  })

  for (const [locale, sections] of [
    ["en-US", ["Overview", "Incidents", "Jobs"]],
    ["de-DE", ["Übersicht", "Incidents", "Jobs"]],
  ] as const) {
    test(`each engine section heads its view with the engine first (${locale})`, async ({
      page,
    }) => {
      for (const [view, section] of [undefined, "incidents", "jobs"].map(
        (name, index) => [name, sections[index]] as const,
      )) {
        const app = await openView(page, { locale, args: { engine: HEALTHY_ENGINE, view } })
        await expect(app.getByRole("heading", { level: 1 })).toHaveText(
          [`${HEALTHY_ENGINE} · ${section}`],
          { timeout: 15_000 },
        )
      }
    })
  }

  test("a slow handshake: nothing paints before the host context arrives, no English or OS-theme flash (#339)", async ({
    page,
  }) => {
    // The host answers five seconds late, so the sample two seconds in stays before its answer
    // under the suite's parallel load too.
    const app = await openView(page, { initDelayMs: 5_000, theme: "dark", locale: "de-DE" })

    await expect.poll(async () => (await hostLog(page)).initializeRequested).toBe(true)
    // Two seconds in, the host has not answered yet: the gate waits for the
    // host context, so the shell's document layer is still empty instead of
    // painting English on the OS theme, to flip a moment later.
    await page.waitForTimeout(2_000)
    const documentLayer = await app.locator("#root").evaluate((root) => ({
      children: root.firstElementChild?.childElementCount,
      text: root.textContent,
    }))
    expect(documentLayer).toEqual({ children: 0, text: "" })
    // The sample came before the handshake ended: the view has not said `initialized` yet.
    expect((await hostLog(page)).initialized).toBe(false)
    // Once the host answers: the German view on the host's dark theme, all three rows in the
    // unstated budget.
    await expectGermanOverview(app)
    expect(await documentTheme(app)).toEqual({ dark: true, dataTheme: "dark", colorScheme: "dark" })
  })

  test("host font: Geist first, then the host's --font-sans in the fallback slot", async ({
    page,
  }) => {
    const app = await openView(page, { fontSans: '"Host Sim Sans", serif' })

    await expectOverview(app)
    const fonts = await app.locator("body").evaluate((body) => {
      const mono = document.createElement("code")
      mono.className = "font-mono"
      mono.textContent = "a1b2c3"
      body.appendChild(mono)
      const result = {
        body: getComputedStyle(body).fontFamily,
        mono: getComputedStyle(mono).fontFamily,
        // The host's value moved off the role name (adoptHostFontVariables).
        roleInline: document.documentElement.style.getPropertyValue("--font-sans"),
        hostSlot: document.documentElement.style.getPropertyValue("--host-font-sans"),
      }
      mono.remove()
      return result
    })
    // The Miragon stack: Geist, then the host's font in the fallback slot,
    // then the system. The host no longer replaces the whole stack …
    expect(fonts.roleInline).toBe("")
    expect(fonts.hostSlot).toBe('"Host Sim Sans", serif')
    expect(fonts.body).toMatch(/^"?Geist"?,/)
    expect(fonts.body.indexOf("Host Sim Sans")).toBeGreaterThan(fonts.body.indexOf("Geist"))
    // … and ids name Geist Mono first, then a monospace stack.
    expect(fonts.mono).toMatch(/^"?Geist Mono"?,.*monospace/)
  })

  test("the served stylesheet inlines no font, sets no height floor and carries the vendored tokens (#339)", async ({
    page,
  }) => {
    const app = await openView(page)
    await expectOverview(app)

    const { css, faces } = await app.locator("html").evaluate(() => {
      const styles = [...document.querySelectorAll("style")]
      const served = styles.find((s) => s.id === "__miragon-served-fonts")
      return {
        css: styles
          .filter((s) => s !== served)
          .map((s) => s.textContent)
          .join("\n"),
        faces: served?.textContent ?? "",
      }
    })
    expect(css).not.toMatch(/font-family:[^;}]*!important/)
    expect(css).not.toMatch(/@font-face|data:font\/woff2/)
    expect(css).not.toMatch(/min-height:\s*600px/)
    // Geist arrives by URL from the server's font route, swap, never inlined.
    expect(faces.match(/@font-face/g)).toHaveLength(2)
    expect(faces).toContain(`${SERVED_FONT_PATH}/geist-latin-wght-normal.woff2`)
    expect(faces).toContain(`${SERVED_FONT_PATH}/geist-mono-latin-wght-normal.woff2`)
    expect(faces.match(/font-display: swap/g)).toHaveLength(2)
    expect(faces).not.toContain("data:")

    // Drift guard on the BUILT bundle: every Miragon colour token resolves to
    // the value pulse-ui vendors (normalized by a canvas, so a minified
    // `#fff` equals `#FFFFFF`): no fork, no stale copy.
    const tokens = vendoredColourTokens()
    expect(tokens.length).toBeGreaterThan(15)
    const drift = await app.locator("html").evaluate((html, expected) => {
      const ctx = document.createElement("canvas").getContext("2d")!
      const normalize = (colour: string) => {
        ctx.fillStyle = "#000000"
        ctx.fillStyle = colour.trim()
        return ctx.fillStyle
      }
      const style = getComputedStyle(html)
      return expected
        .filter(([name, value]) => normalize(style.getPropertyValue(name)) !== normalize(value))
        .map(([name]) => name)
    }, tokens)
    expect(drift).toEqual([])
  })

  test("a host height budget: the view scrolls inside it instead of reporting more", async ({
    page,
  }) => {
    const app = await openView(page, { maxHeight: 220 })

    await expectOverview(app, 3)
    // The shell's document layer is the scroll container, capped at the budget.
    const container = await app.locator("#root").evaluate((root) => {
      const el = root.firstElementChild as HTMLElement
      return {
        maxHeight: getComputedStyle(el).maxHeight,
        scrolls: el.scrollHeight > el.clientHeight,
        height: el.getBoundingClientRect().height,
      }
    })
    expect(container).toMatchObject({ maxHeight: "220px", scrolls: true })
    // The report belongs to the capped list (at least the container) and
    // stays inside the budget.
    const reported = await settledHeight(page, app)
    expect(reported).toBeGreaterThanOrEqual(Math.floor(container.height))
    expect(reported).toBeLessThanOrEqual(220)
  })

  // #396: a list view fits a usual budget as a card. It never turns into one
  // scroll box inside the chat (the 220 px case above is the safety net).
  test("a 600 px budget: the list view fits as a card, without a scroll of its own", async ({
    page,
  }) => {
    const app = await openView(page, { args: JOBS_ARGS, maxHeight: 600 })

    await expectJobs(app, 13)
    const container = await app.locator("#root").evaluate((root) => {
      const el = root.firstElementChild as HTMLElement
      return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
    })
    expect(container.scrollHeight).toBeLessThanOrEqual(container.clientHeight)
  })

  test("an inline view reports its own height, below the old 600 px floor (#339, K40)", async ({
    page,
  }) => {
    const app = await openView(page, { args: JOBS_ARGS })

    await expectJobs(app, 13)
    // The old html/body/#root floor reported 600 for every view. `settledHeight`
    // waits for the report that equals the content's max-content height.
    const reported = await settledHeight(page, app)
    expect(reported).toBeLessThan(600)
    expect(reported).toBeGreaterThan(200)
  })

  test("host with fullscreen: the toggle requests it and follows the host's switch", async ({
    page,
  }) => {
    const app = await openView(page, {
      displayModes: ["inline", "fullscreen"],
      maxHeight: ONE_DEFINITION_BUDGET,
    })

    // Inline, the toggle's bar above the view leaves this budget room for one row.
    await expectOverview(app, 1)
    await app.getByRole("button", { name: CHROME.enterFullscreen }).click()

    await expect.poll(async () => (await hostLog(page)).displayModeRequests).toEqual(["fullscreen"])
    await expect(app.getByRole("button", { name: CHROME.exitFullscreen })).toBeVisible()
    // Fullscreen fits nothing: every row shows.
    await expectOverview(app, 3)
  })
})

/**
 * Geist and Geist Mono come from the server's own font route, admitted by the
 * view's CSP (`resourceDomains`). Where they cannot arrive, the host's font
 * renders, at once (`font-display: swap`) and without moving the layout.
 */
test.describe("served fonts (Geist from the server's font route)", () => {
  /** The name of the first definition (body text) and its key (an id, `font-mono`). */
  const nameCell = (app: FrameLocator) => app.getByText("Customer Onboarding", { exact: true })
  const keyCell = (app: FrameLocator) => app.getByText("customer-onboarding", { exact: true })

  /**
   * What the text of `locator` renders in WITHOUT Geist: a twin with the same
   * text and size in the element's stack minus its Geist entries: the host's
   * font where the host sent one, else the system's.
   */
  async function fallbackFonts(page: Page, app: FrameLocator, locator: Locator) {
    const id = await locator.evaluate((el) => {
      const style = getComputedStyle(el)
      const twin = document.createElement("span")
      twin.id = `fallback-${Math.random().toString(36).slice(2)}`
      twin.textContent = el.textContent
      twin.style.fontFamily = style.fontFamily
        .split(",")
        .filter((family) => !/geist/i.test(family))
        .join(",")
      twin.style.fontSize = style.fontSize
      twin.style.fontWeight = style.fontWeight
      // Beside the text in its cell, never inside a line that truncates: an ellipsis there
      // would draw in the line's own font.
      ;(el.closest("td") ?? el.parentElement!).appendChild(twin)
      return twin.id
    })
    const twin = app.locator(`#${id}`)
    try {
      return await renderedFonts(page, twin)
    } finally {
      await twin.evaluate((el) => el.remove())
    }
  }

  test("fonts allowed: body text renders in Geist and ids in Geist Mono, loaded once from the font route", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const requests = fontRequests(page)
    const app = await openView(page)
    await expectOverview(app)

    await expect
      .poll(() => servedFaces(app), { timeout: 15_000 })
      .toEqual({ Geist: "loaded", "Geist Mono": "loaded" })
    // What Chromium drew the text with, not just the stack it was given (the whole line, so no
    // ellipsis draws in the line's font).
    await wholeIdLines(app)
    expect(await renderedFonts(page, nameCell(app))).toEqual(["Geist"])
    expect(await renderedFonts(page, keyCell(app))).toEqual(["Geist Mono"])
    // Each file once, from the server that served the view, by its versioned URL.
    expect(requests.map((url) => new URL(url).pathname).sort()).toEqual([
      `${SERVED_FONT_PATH}/geist-latin-wght-normal.woff2`,
      `${SERVED_FONT_PATH}/geist-mono-latin-wght-normal.woff2`,
    ])
    expect(errors).toEqual([])
  })

  test("a host that ignores resourceDomains: the host's font renders, and the layout holds", async ({
    page,
  }) => {
    const fontSans = '"Host Sim Sans", serif'
    // A budget every row fits under either font, so the two layouts hold the same rows.
    const allowed = await openView(page, { fontSans, maxHeight: 1000 })
    await expectOverview(allowed, 3)
    await expect
      .poll(() => servedFaces(allowed), { timeout: 15_000 })
      .toEqual({ Geist: "loaded", "Geist Mono": "loaded" })
    const withGeist = await listLayout(page, allowed)

    const errors = collectErrors(page)
    const blocked = await openView(page, { fontSans, ignoreResourceDomains: true, maxHeight: 1000 })
    await expectOverview(blocked, 3)
    // The CSP refuses both files; the faces fail instead of hanging.
    await expect
      .poll(() => servedFaces(blocked), { timeout: 15_000 })
      .toEqual({ Geist: "error", "Geist Mono": "error" })
    const withoutGeist = await listLayout(page, blocked)
    await wholeIdLines(blocked)
    const name = await renderedFonts(page, nameCell(blocked))
    expect(name).not.toContain("Geist")
    expect(name).toEqual(await fallbackFonts(page, blocked, nameCell(blocked)))
    const key = await renderedFonts(page, keyCell(blocked))
    expect(key).not.toContain("Geist Mono")
    expect(key).toEqual(await fallbackFonts(page, blocked, keyCell(blocked)))

    // The fallback moves nothing that matters: same rows, same height within
    // tolerance, no horizontal overflow either way.
    expect(withGeist.overflow).toBeLessThanOrEqual(0)
    expect(withoutGeist.overflow).toBeLessThanOrEqual(0)
    expectWithin(withoutGeist.row.height, withGeist.row.height, 0.05, "first row height")
    expectWithin(withoutGeist.table.height, withGeist.table.height, 0.05, "table height")
    expectWithin(withoutGeist.reported, withGeist.reported, 0.05, "reported view height")
    // The only complaints are the refused font loads.
    expect(errors.length).toBeGreaterThan(0)
    expect(errors.filter((line) => !/font/i.test(line))).toEqual([])
  })

  test("a font route the browser cannot reach: the view paints at once in the fallback (swap)", async ({
    page,
  }) => {
    // Held, never answered: nothing may wait for the files.
    await page.route(`**${SERVED_FONT_PATH}/**`, () => {})
    const app = await openView(page)
    await expectOverview(app)

    expect(await servedFaces(app)).toEqual({ Geist: "loading", "Geist Mono": "loading" })
    const name = await renderedFonts(page, nameCell(app))
    expect(name).not.toContain("Geist")
    expect(name).toEqual(await fallbackFonts(page, app, nameCell(app)))
  })
})

test.describe("real BPMN view (engine_open_cockpit, a process)", () => {
  test("dark host: the canvas follows the theme as the editors' does, its ink, link and zoom bar legible, the logo clear of the zoom controls (D10 point 7, N122/N129)", async ({
    page,
  }, testInfo) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
      theme: "dark",
    })

    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    // Four sequence flows of the fixture diagram rendered.
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    await testInfo.attach("bpmn-dark-host", {
      body: await page.screenshot(),
      contentType: "image/png",
    })
    expect((await documentTheme(app)).dark).toBe(true)

    // The canvas alone is the image (its SVG), the zoom controls and bpmn.io's link beside it.
    expect(await canvas.evaluate((el) => el.tagName.toLowerCase())).toBe("svg")
    // The paper is the view's dark ground; bpmn-js draws its flows, their arrowheads, its shapes
    // and its labels in the view's text, the shapes filled with the paper.
    const dark = await canvasColours(canvas)
    expect(dark.paper).toEqual(dark.ground)
    expect(relativeLuminance(dark.paper)).toBeLessThan(0.05)
    for (const ink of [dark.flow, dark.arrowhead, dark.startStroke, dark.label]) {
      expect(ink).toEqual(dark.text)
    }
    expect(dark.startFill).toEqual(dark.paper)
    expect(contrast(dark.label, dark.paper)).toBeGreaterThanOrEqual(4.5)
    // bpmn.io's link (a bpmn-js licence term) stays legible on the dark paper.
    expect(contrast(dark.credit, dark.paper)).toBeGreaterThanOrEqual(4.5)
    // The zoom bar is in the theme too: a dark card, its icons light on it.
    expect(relativeLuminance(dark.zoomBar)).toBeLessThan(0.05)
    expect(contrast(dark.zoomIcon, dark.zoomBar)).toBeGreaterThanOrEqual(4.5)

    // The bpmn.io logo stays (a bpmn-js licence term) but no longer covers a
    // zoom button: a click on each button's centre reaches the button.
    const logo = app.locator(".bjs-powered-by")
    await expect(logo).toBeVisible()
    for (const name of ["Zoom in", "Fit to viewport", "Zoom out"]) {
      const button = app.getByRole("button", { name })
      const hit = await button.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return top !== null && el.contains(top)
      })
      expect(hit, `${name} is covered`).toBe(true)
    }

    // The nearest mode scope decides, as pulse-ui's: a light island in the dark host draws a light
    // canvas, its ink dark.
    const frame = canvas.locator("xpath=ancestor::*[@data-slot='bpmn-canvas'][1]/..")
    await frame.evaluate((el) => el.setAttribute("data-theme-mode", "light"))
    const island = await canvasColours(canvas)
    expect(relativeLuminance(island.paper)).toBeGreaterThan(0.95)
    expect(relativeLuminance(island.label)).toBeLessThan(0.05)
    await frame.evaluate((el) => el.removeAttribute("data-theme-mode"))

    // The host turns light: the canvas follows on the drawing it has, never drawing anew.
    await canvas.evaluate((el) => el.setAttribute("data-drawn", "dark"))
    await page.evaluate(() =>
      (
        window as unknown as { __hostSim: { setContext: (p: unknown) => void } }
      ).__hostSim.setContext({ theme: "light" }),
    )
    await expect
      .poll(async () => relativeLuminance((await canvasColours(canvas)).paper))
      .toBeGreaterThan(0.95)
    const light = await canvasColours(canvas)
    expect(relativeLuminance(light.label)).toBeLessThan(0.05)
    expect(light.arrowhead).toEqual(light.label)
    expect(await canvas.getAttribute("data-drawn")).toBe("dark")
  })

  // The editors' dark canvas: a marker in its tone's light value on the neutral status surface, the
  // count badges solid on a ring of paper; each held to WCAG on the paper it lies on.
  test("dark host: an instance's incident paints in its tone on the neutral surface, its name in the ink", async ({
    page,
  }, testInfo) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "instance-detail", processInstanceId: "pi-invoice-42" },
      theme: "dark",
    })
    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    await testInfo.attach("bpmn-dark-incident", {
      body: await page.screenshot(),
      contentType: "image/png",
    })
    const task = canvas.locator('[data-element-id="approveInvoice"]')
    const outline = task.locator(".djs-visual > rect").first()
    const name = task.locator(".djs-visual > text").first()
    const paper = canvas.locator("xpath=ancestor::*[@data-slot='bpmn-canvas'][1]")
    const [stroke, fill, ink, ground, danger, surface, text] = await Promise.all([
      colourOf(outline, "stroke"),
      colourOf(outline, "fill"),
      colourOf(name, "fill"),
      colourOf(paper, "backgroundColor"),
      roleColour(paper, "--danger"),
      roleColour(paper, "--danger-surface"),
      roleColour(paper, "--foreground"),
    ])
    expect(stroke).toEqual(danger)
    expect(fill).toEqual(surface)
    expect(ink).toEqual(text)
    expect(contrast(stroke, ground)).toBeGreaterThanOrEqual(3)
    expect(contrast(stroke, fill)).toBeGreaterThanOrEqual(3)
    expect(contrast(ink, fill)).toBeGreaterThanOrEqual(4.5)
  })

  test("dark host: a running count is a solid badge on a ring of the dark paper, its number legible", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
      theme: "dark",
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    await modes.getByRole("radio", { name: "Running" }).click()
    const badge = app.locator(".bpmn-overlay-badge--instance-count")
    await expect(badge).toHaveText(["2"], { timeout: 15_000 })
    const paper = app.locator("[data-slot='bpmn-canvas']").first()
    const [fill, number, ground, ring] = await Promise.all([
      colourOf(badge, "backgroundColor"),
      colourOf(badge, "color"),
      colourOf(paper, "backgroundColor"),
      badge.evaluate((el) => getComputedStyle(el).boxShadow),
    ])
    expect(relativeLuminance(ground)).toBeLessThan(0.05)
    expect(contrast(number, fill)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(fill, ground)).toBeGreaterThanOrEqual(3)
    expect(ring).toBe(`rgb(${ground.join(", ")}) 0px 0px 0px 2px`)
  })

  // High contrast as the editors' canvas: a state's outline at 3 px, a badge edged in the ink.
  test("high contrast (data-cd-kontrast): an incident's outline at 3 px", async ({ page }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "instance-detail", processInstanceId: "pi-invoice-42" },
      theme: "dark",
    })
    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    const outline = canvas
      .locator('[data-element-id="approveInvoice"].highlight-incident .djs-visual > rect')
      .first()
    const width = () => outline.evaluate((el) => getComputedStyle(el).strokeWidth)
    expect(await width()).toBe("2px")
    await app.locator("html").evaluate((html) => html.setAttribute("data-cd-kontrast", "hoch"))
    expect(await width()).toBe("3px")
  })

  // The one badge scheme (owner decision 2026-11-24): what runs at an element is its count alone,
  // no outline; in high contrast the badge is edged in the ink instead of its ring.
  test("high contrast (data-cd-kontrast): a running count outlines nothing, its badge edged in the ink instead of its ring", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
      theme: "dark",
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    await modes.getByRole("radio", { name: "Running" }).click()
    const badge = app.locator(".bpmn-overlay-badge--instance-count")
    await expect(badge).toHaveText(["2"], { timeout: 15_000 })
    await expect(app.locator(".djs-shape.highlight-running")).toHaveCount(0)
    await app.locator("html").evaluate((html) => html.setAttribute("data-cd-kontrast", "hoch"))
    const paper = app.locator("[data-slot='bpmn-canvas']").first()
    const [edge, ink, ground] = await Promise.all([
      badge.evaluate((el) => {
        const style = getComputedStyle(el)
        return { shadow: style.boxShadow, outline: `${style.outlineWidth} ${style.outlineStyle}` }
      }),
      colourOf(badge, "outlineColor"),
      colourOf(paper, "backgroundColor"),
    ])
    expect(edge).toEqual({ shadow: "none", outline: "1px solid" })
    expect(ink).toEqual(await roleColour(paper, "--foreground"))
    // The edge parts the badge from the paper whatever the badge's own fill.
    expect(contrast(ink, ground)).toBeGreaterThanOrEqual(3)
  })

  // Forced colours (a Windows contrast theme): the browser forces no SVG paint, so the canvas
  // takes the system's palette itself, its markers Highlight and its badges Canvas with
  // CanvasText as the editors'; an incident's outline wider than a running one's.
  test("forced colours: the drawing in the system's palette, an incident's outline Highlight at 3 px", async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" })
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "instance-detail", processInstanceId: "pi-invoice-42" },
      theme: "light",
    })
    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    await testInfo.attach("bpmn-forced-colours-incident", {
      body: await page.screenshot(),
      contentType: "image/png",
    })
    const paper = canvas.locator("xpath=ancestor::*[@data-slot='bpmn-canvas'][1]")
    const system = await systemColours(paper)
    const outline = canvas.locator('[data-element-id="approveInvoice"] .djs-visual > rect').first()
    const drawn = await computedOf({
      paper: [paper, "backgroundColor"],
      flow: [canvas.locator(".djs-connection .djs-visual > path").first(), "stroke"],
      label: [canvas.locator("text.djs-label").first(), "fill"],
      name: [
        canvas.locator('[data-element-id="approveInvoice"] .djs-visual > text').first(),
        "fill",
      ],
      shapeFill: [
        canvas.locator('[data-element-id="StartEvent_received"] .djs-visual > circle'),
        "fill",
      ],
      incidentStroke: [outline, "stroke"],
      incidentFill: [outline, "fill"],
      incidentWidth: [outline, "strokeWidth"],
      credit: [paper.locator(".bjs-powered-by"), "color"],
      edge: [paper, "borderTopColor"],
    })
    // The host's light theme does not leave the drawing light on the system's dark ground.
    expect(drawn).toEqual({
      paper: system.Canvas,
      flow: system.CanvasText,
      label: system.CanvasText,
      name: system.CanvasText,
      shapeFill: system.Canvas,
      incidentStroke: system.Highlight,
      incidentFill: system.Canvas,
      incidentWidth: "3px",
      credit: system.LinkText,
      edge: system.CanvasText,
    })
  })

  test("forced colours: a running count's badge Canvas with CanvasText, edged in CanvasText, also in high contrast", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme: "light" })
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
      theme: "dark",
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    await modes.getByRole("radio", { name: "Running" }).click()
    const badge = app.locator(".bpmn-overlay-badge--instance-count")
    await expect(badge).toHaveText(["2"], { timeout: 15_000 })
    const paper = app.locator("[data-slot='bpmn-canvas']").first()
    const system = await systemColours(paper)
    const read = () =>
      computedOf({
        paper: [paper, "backgroundColor"],
        badgeFill: [badge, "backgroundColor"],
        badgeText: [badge, "color"],
        badgeEdge: [badge, "borderTopColor"],
        badgeEdgeWidth: [badge, "borderTopWidth"],
        badgeShadow: [badge, "boxShadow"],
      })
    const expected = {
      paper: system.Canvas,
      badgeFill: system.Canvas,
      badgeText: system.CanvasText,
      badgeEdge: system.CanvasText,
      badgeEdgeWidth: "1px",
      badgeShadow: "none",
    }
    expect(await read()).toEqual(expected)
    // High contrast edges a badge in the ink, but under forced colours the system's palette wins.
    await app.locator("html").evaluate((html) => html.setAttribute("data-cd-kontrast", "hoch"))
    expect(await read()).toEqual(expected)

    // The heat blends by the palette's lightness, not the host's dark mode: multiplied into a
    // light Canvas, the legend alike.
    await modes.getByRole("radio", { name: "Throughput · 30 days" }).click()
    const layer = app.locator("canvas[aria-hidden='true']")
    await expect.poll(() => heatPainted(layer)).toBe(true)
    expect(await layer.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("multiply")
    expect(await heatLegendBlend(app)).toBe("multiply")
  })

  // An instance's activity tree names the process at its root, so the view marks the process too:
  // a marker paints its own shape's outline, never what lies inside the process or a label.
  test("an instance's markers paint their shapes alone: every label keeps its ink, the other shapes theirs", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "instance-detail", processInstanceId: "pi-invoice-42" },
    })
    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    const drawn = await canvas.evaluate((svg) => {
      const ink = (el: Element) => {
        const style = getComputedStyle(el)
        return { fill: style.fill, stroke: style.stroke, strokeWidth: style.strokeWidth }
      }
      const outline = (id: string) =>
        svg.querySelector(`[data-element-id="${id}"] > .djs-visual > :first-child`)!
      /** A `--cd-*` token as the browser computes it, to compare with what a shape paints. */
      const token = (name: string) => {
        const probe = document.createElement("span")
        probe.style.color = `var(--cd-${name})`
        svg.parentElement!.appendChild(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
        return color
      }
      return {
        labels: [...svg.querySelectorAll("text")].map((text) => ({
          text: text.textContent,
          ...ink(text),
        })),
        incident: ink(outline("approveInvoice")),
        start: ink(outline("StartEvent_received")),
        running: { stroke: token("blau"), fill: token("info-soft") },
        danger: token("danger"),
        rootMarked: svg.querySelector(".highlight-running:not(.djs-shape)") !== null,
      }
    })
    // The process (the tree's root) carries the running marker, and it paints nothing.
    expect(drawn.rootMarked).toBe(true)
    // Every text in one ink, bpmn-js's dark one, never stroked: the labels beside the events,
    // the gateway and the flows, and the task's name inside its marked shape.
    expect(drawn.labels.length).toBeGreaterThanOrEqual(6)
    expect(new Set(drawn.labels.map((label) => label.fill)).size).toBe(1)
    for (const label of drawn.labels) {
      expect(label, `"${label.text}" keeps bpmn-js's ink`).toMatchObject({ stroke: "none" })
      expect(label.fill).not.toBe(drawn.running.stroke)
    }
    // The incident's task in its tone; the start event, which no marker names, as bpmn-js drew it.
    expect(drawn.incident).toMatchObject({ stroke: drawn.danger, strokeWidth: "2px" })
    expect(drawn.start.stroke).not.toBe(drawn.running.stroke)
    expect(drawn.start.fill).not.toBe(drawn.running.fill)
  })

  // The flow's "Running" end to end: the server's real feed against the stub's statistics, its
  // count on the built diagram (hidden from assistive technology) and the values under it.
  test("the process flow shows what runs at each element now, read from the engine", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    // No other module's mode: the flow offers what the engine reads, nothing to probe.
    await expect(modes.getByRole("radio")).toHaveText([
      "Incidents",
      "Running",
      "Throughput · 30 days",
    ])
    await modes.getByRole("radio", { name: "Running" }).click()

    await expect(
      app.getByText("diagram v3 (latest) · running now, counts span 1 version"),
    ).toBeVisible({
      timeout: 15_000,
    })
    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    // The two instances at approveInvoice, as a badge on that element: a drawing, its count in
    // words in the values below.
    const badge = app.locator(".bpmn-overlay-badge--instance-count")
    await expect(badge).toHaveText(["2"])
    await expect(badge).toHaveAttribute("aria-hidden", "true")
    // What the diagram's frame says to assistive technology: the image, bpmn.io's link and the
    // zoom controls, never a bare "2" or bpmn-js's drilldown trail (a list of the process's name).
    const frame = canvas.locator("xpath=ancestor::*[@data-slot='bpmn-canvas'][1]/..")
    const exposed = (await frame.ariaSnapshot())
      .split("\n")
      .map((line) => /^- ([\w-]+)(?: "([^"]*)")?/.exec(line))
      .filter((match): match is RegExpExecArray => match !== null)
      .map(([, role, name]) => (name === undefined ? role : `${role} "${name}"`))
    expect(exposed).toEqual([
      'img "BPMN process diagram"',
      'link "Powered by bpmn.io"',
      'button "Zoom in"',
      'button "Fit to viewport"',
      'button "Zoom out"',
    ])

    await app.getByText("Values per activity").click()
    const values = app.getByRole("region", { name: "Values per activity" })
    await expect(values.getByRole("row")).toHaveCount(2)
    await expect(values.getByRole("row").nth(1)).toContainText("Approve Invoice")
    await expect(values.getByRole("row").nth(1)).toContainText("approveInvoice")
  })

  // The labels bpmn-js draws are its own Arial at its sizes, the canvas text of Camunda Modeler and
  // bpmn.io, whose label boxes are sized for it (a named deviation: the guide asks for Geist on SVG
  // text). "Invoice rejected" fits its 80 px box in Arial (77 px) and would wrap in Geist (81 px);
  // the count badge over the canvas, chrome, stays in Geist.
  test("the diagram's labels keep bpmn-js's Arial, so a label sized for it keeps one line, the badge Geist", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    await modes.getByRole("radio", { name: "Running" }).click()
    const canvas = app.getByRole("img", { name: "BPMN process diagram" })
    await expect(canvas.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    const badge = app.locator(".bpmn-overlay-badge--instance-count")
    await expect(badge).toHaveText(["2"])
    await canvas.evaluate(() => document.fonts.ready)

    const drawn = await canvas.evaluate((svg) => {
      const text = (id: string) => svg.querySelector(`[data-element-id="${id}"] text`)!
      const font = (el: Element) => {
        const style = getComputedStyle(el)
        return { family: style.fontFamily, size: style.fontSize }
      }
      const rejected = text("EndEvent_rejected_label")
      const box = svg.querySelector('[data-element-id="EndEvent_rejected_label"] .djs-hit')!
      const context = document.createElement("canvas").getContext("2d")!
      context.font = "11px Geist"
      return {
        rejected: {
          text: rejected.textContent,
          lines: rejected.querySelectorAll("tspan").length,
          ...font(rejected),
        },
        task: font(text("approveInvoice")),
        box: Number(box.getAttribute("width")),
        geistLoaded: document.fonts.check("11px Geist"),
        inGeist: context.measureText(rejected.textContent ?? "").width,
      }
    })
    // The case is one Geist would break: the box is narrower than the label in Geist.
    expect(drawn.geistLoaded).toBe(true)
    expect(drawn.inGeist).toBeGreaterThan(drawn.box)
    expect(drawn.rejected).toEqual({
      text: "Invoice rejected",
      lines: 1,
      family: "Arial, sans-serif",
      size: "11px",
    })
    expect(drawn.task).toEqual({ family: "Arial, sans-serif", size: "12px" })
    expect(await badge.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Geist"?,/)
  })

  // The flow's "Throughput" end to end: the real feed's history reads against the stub, the heat
  // painted in the theme's ramp on the built diagram, and the values under it.
  test("the process flow paints what the last 30 days' instances passed, read from the history", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    await modes.getByRole("radio", { name: "Throughput · 30 days" }).click()

    await expect(
      app.getByText(/^diagram v3 \(latest\) · 12 instances started since .+, on 1 version$/),
    ).toBeVisible({ timeout: 15_000 })
    const heat = app.getByRole("img", { name: "BPMN process diagram with the throughput as heat" })
    await expect(heat.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    await expect(
      app.getByText(/Read from the engine's history \(history level activity or higher\)/),
    ).toBeVisible()
    // The layer took its ramp from the canvas's variables: something is painted, multiplied into
    // the light paper as its legend shows it.
    const painted = app.locator("canvas[aria-hidden='true']")
    await expect.poll(() => heatPainted(painted)).toBe(true)
    expect(await painted.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("multiply")
    expect(await heatLegendBlend(app)).toBe("multiply")

    await app.getByText("Values per activity").click()
    const values = app.getByRole("region", { name: "Values per activity" })
    // Most passed first: the twelve started; approveInvoice passed ten, and two still wait there.
    await expect(values.getByRole("row").nth(1)).toContainText("Invoice received")
    await expect(values.getByRole("row").nth(1)).toContainText("12")
    await expect(values.getByRole("row").nth(2)).toContainText("Approve Invoice")
    await expect(values.getByRole("row").nth(2).getByRole("cell").nth(1)).toHaveText("10")
    await expect(values.getByRole("row").nth(2).getByRole("cell").nth(2)).toHaveText("2")
  })
})

/** Whether the heat layer painted a pixel. */
async function heatPainted(layer: Locator): Promise<boolean> {
  return await layer.evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height)
    return pixels ? pixels.data.some((value, i) => i % 4 === 3 && value > 0) : false
  })
}

/** How the heat legend's ramp meets its swatch, the canvas's paper. */
async function heatLegendBlend(app: FrameLocator): Promise<string> {
  return await app
    .locator("[data-part='heat-ramp']")
    .evaluate((el) => getComputedStyle(el).mixBlendMode)
}

test.describe("the heat on the dark canvas", () => {
  // The dark canvas screens the heat into its paper, so its white labels stay white, and the legend
  // shows the ramp the same way; a host that turns light repaints both multiplied.
  test("dark host: the throughput screens into the dark paper, its legend alike, light again with the host", async ({
    page,
  }, testInfo) => {
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" },
      theme: "dark",
    })
    const modes = app.getByRole("radiogroup", { name: "Process flow display" })
    await expect(modes).toBeVisible({ timeout: 15_000 })
    await modes.getByRole("radio", { name: "Throughput · 30 days" }).click()
    const heat = app.getByRole("img", { name: "BPMN process diagram with the throughput as heat" })
    await expect(heat.locator(".djs-connection")).toHaveCount(4, { timeout: 15_000 })
    const layer = app.locator("canvas[aria-hidden='true']")
    await expect.poll(() => heatPainted(layer)).toBe(true)
    await testInfo.attach("bpmn-dark-heat", {
      body: await page.screenshot(),
      contentType: "image/png",
    })
    expect(await layer.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("screen")
    expect(await heatLegendBlend(app)).toBe("screen")
    const swatch = app.locator("[data-part='heat-ramp']").locator("..")
    expect(await luminance(swatch, "backgroundColor")).toBeLessThan(0.15)
    expect(await luminance(heat.locator("text").first(), "fill")).toBeGreaterThan(0.95)

    await page.evaluate(() =>
      (
        window as unknown as { __hostSim: { setContext: (p: unknown) => void } }
      ).__hostSim.setContext({ theme: "light" }),
    )
    await expect
      .poll(() => layer.evaluate((el) => getComputedStyle(el).mixBlendMode))
      .toBe("multiply")
    expect(await heatLegendBlend(app)).toBe("multiply")
    expect(await luminance(swatch, "backgroundColor")).toBeGreaterThan(0.95)
  })
})

/**
 * The kit's design-system foundation in the BUILT bundle (#322): the Miragon
 * role variables reach the view (pulse-ui's theme survived Tailwind), Lucide
 * icons draw at the CI stroke through lucide-react's own strokeWidth, never a
 * CSS rule (2.5 at every size), and an alarming KPI is a neutral figure with
 * its tone's icon of its own shape and its words, on an untinted tile, never a
 * coloured number (invariant 6).
 */
test.describe("kit foundation (engine_open_cockpit, the jobs)", () => {
  test("a row holding an id and its actions is the row height: 28 px, 40 px comfortable", async ({
    page,
  }) => {
    // Wide enough for the Instance column (hidden below 64rem), so a row holds its id's copy button.
    const app = await openView(page, { args: JOBS_ARGS, width: 1100, maxHeight: 900 })
    const region = app.getByRole("region", { name: "Jobs", exact: true })
    await expect(region).toBeVisible({ timeout: 15_000 })
    const heights = await region.evaluate((el) => {
      // The stub's job-2 (never written): job-1, the first row, is the write scenario's, and a
      // retried job-1 has retries left and so no row actions.
      const row = [...el.querySelectorAll<HTMLTableRowElement>("tbody tr")].find((candidate) =>
        candidate.textContent?.includes("Card expired"),
      )!
      const copy = row.querySelector<HTMLElement>("button[aria-label^='Copy']")
      // The row's actions (its menu; Retry job too where the toolset writes), the xs buttons of a
      // table row.
      const actions = [...row.lastElementChild!.querySelectorAll<HTMLElement>("button")]
      const root = document.documentElement
      const rowHeight = () => ({
        row: row.getBoundingClientRect().height,
        role: parseFloat(getComputedStyle(row).getPropertyValue("--row-h")) * 16,
        copy: copy?.getBoundingClientRect().height,
        actions: [...new Set(actions.map((action) => action.getBoundingClientRect().height))],
      })
      const compact = rowHeight()
      root.setAttribute("data-density", "comfortable")
      const comfortable = rowHeight()
      root.removeAttribute("data-density")
      return {
        shown: !!copy && copy.offsetParent !== null,
        actions: actions.map((action) => action.getAttribute("aria-label") ?? action.textContent),
        compact,
        comfortable,
      }
    })
    expect(heights.shown, "the row holds an id's copy button").toBe(true)
    expect(heights.actions).toContainEqual(
      expect.stringMatching(/^More actions \(Job at chargeCard, instance [^)]+\)$/),
    )
    // The 24 px copy button and the row's 24 px actions (32 px comfortable) fit the cell with its
    // padding and its rule: the row keeps the row height, and a one-line row is exactly it.
    expect(heights.compact).toEqual({ row: 28, role: 28, copy: 24, actions: [24] })
    expect(heights.comfortable).toEqual({ row: 40, role: 40, copy: 32, actions: [32] })
  })

  test("role variables, Lucide strokes and the tone model reach the rendered view", async ({
    page,
  }) => {
    const app = await openView(page, {
      args: JOBS_ARGS,
      displayModes: ["inline", "fullscreen"],
    })
    const handOff = app.getByRole("button", { name: "Assess in chat" })
    await expect(handOff).toBeVisible({ timeout: 15_000 })

    const roles = await app.locator("html").evaluate((el) => {
      const style = getComputedStyle(el)
      return [
        "--danger-ink",
        "--warning-ink",
        "--success-ink",
        "--info-ink",
        "--link",
        "--focus",
        "--primary-hover",
        "--scrim",
      ].map((name) => style.getPropertyValue(name).trim())
    })
    for (const value of roles) expect(value).not.toBe("")
    // The Miragon brand, not the shadcn neutrals: links in --cd-blau-link.
    const link = await app.locator("html").evaluate((el) => {
      const ctx = document.createElement("canvas").getContext("2d")!
      ctx.fillStyle = getComputedStyle(el).getPropertyValue("--link").trim()
      return ctx.fillStyle
    })
    expect(link).toBe("#2b50d4")

    const stroke = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).strokeWidth)
    // The CI stroke at every size: 2.5, the 12 px icon of a row's 24 px icon button and the 16 px
    // one of the frame's 28 px icon button included (no narrower stroke for dense chrome).
    expect(await stroke(handOff.locator("svg.lucide"))).toBe("2.5px")
    const rowMenu = app
      .getByRole("button", { name: /^More actions \(/ })
      .first()
      .locator("svg.lucide")
    expect(await stroke(rowMenu)).toBe("2.5px")
    expect(await rowMenu.evaluate((svg) => svg.getBoundingClientRect().width)).toBe(12)
    const fullscreen = app.locator("svg.lucide-maximize-2")
    expect(await stroke(fullscreen)).toBe("2.5px")
    expect(await fullscreen.getAttribute("width")).toBe("16")
    // No glyph icon anywhere in the view.
    expect(await app.locator("body").innerText()).not.toMatch(/[✦⊡▦↗›⚠⚙⏱⤧▶✓✕▤⊞↻]/)

    // The count of the jobs without retries, in its scope's segment (the tiles are gone): the
    // danger tone's icon of its own shape before a neutral number, never a coloured one.
    const segment = app.getByRole("radio", { name: /^Without retries/ })
    await expect(segment).toBeVisible()
    const count = await segment.evaluate((el) => {
      const icon = el.querySelector("svg")!
      const digits = icon.nextElementSibling as HTMLElement
      return {
        icon: icon.getAttribute("class"),
        iconColour: getComputedStyle(icon).color,
        digits: getComputedStyle(digits).color,
        label: getComputedStyle(el).color,
      }
    })
    expect(count.icon, "the alarm is the danger tone's icon of its own shape").toContain(
      "lucide-circle-x",
    )
    expect(count.iconColour, "the icon carries the tone, the number does not").not.toBe(
      count.digits,
    )
    expect(count.digits, "the number stays neutral").not.toBe(count.iconColour)
  })

  test("forced colours: the current section keeps a Highlight ring, a status dot turns CanvasText, an outline marks focus only", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" })
    const app = await openView(page)
    await expectOverview(app)
    await expect(
      app.getByRole("navigation", { name: "Cockpit sections" }).locator('[aria-current="page"]'),
    ).toBeVisible()

    const seen = await app.locator("html").evaluate(() => {
      // The system colours as this browser resolves them, from a probe of each.
      const system = (colour: string) => {
        const probe = document.createElement("i")
        probe.style.color = colour
        document.body.append(probe)
        const value = getComputedStyle(probe).color
        probe.remove()
        return value
      }
      const section = getComputedStyle(document.querySelector('nav button[aria-current="page"]')!)
      const dot = document.querySelector(
        ".bg-success, .bg-warning, .bg-danger, .bg-info, .bg-muted-foreground",
      )!
      return {
        canvas: system("Canvas"),
        canvasText: system("CanvasText"),
        highlight: system("Highlight"),
        ring: `${section.outlineStyle} ${section.outlineColor}`,
        dot: getComputedStyle(dot).backgroundColor,
      }
    })
    // Its fill alone marked the current section; forced colours paint every fill Canvas.
    expect(seen.ring).toBe(`solid ${seen.highlight}`)
    expect(seen.dot).toBe(seen.canvasText)
    expect(seen.dot).not.toBe(seen.canvas)

    // The kit's focus ring is a shadow, which forced colours drop: its outline carries focus
    // there, drawn only while focus is visible, so no control wears a frame at rest.
    const jobs = app
      .getByRole("navigation", { name: "Cockpit sections" })
      .getByRole("button", { name: "Jobs" })
    const outline = () =>
      jobs.evaluate((el) => {
        const style = getComputedStyle(el)
        return {
          style: style.outlineStyle,
          width: parseFloat(style.outlineWidth),
          color: style.outlineColor,
        }
      })
    expect((await outline()).style, "a control at rest draws no outline").toBe("none")
    await jobs.focus()
    await page.keyboard.press("Shift+Tab")
    await page.keyboard.press("Tab")
    await expect(jobs).toBeFocused()
    const focused = await outline()
    expect(focused.style, "a control keyboard focus reaches draws an outline").not.toBe("none")
    expect(focused.width).toBeGreaterThanOrEqual(2)
    expect(focused.color, "in a system colour, never transparent").not.toBe("rgba(0, 0, 0, 0)")
  })

  test("high contrast (data-cd-kontrast): no shadows, a 3 px focus ring", async ({ page }) => {
    const app = await openView(page, { args: JOBS_ARGS })
    await expectJobs(app, 13)
    const current = app
      .getByRole("navigation", { name: "Cockpit sections" })
      .getByRole("button", { name: "Jobs" })
    /**
     * The focused section's ring: a line tab of the head's bar draws it inside (the kit's inset
     * ring, so the bar's edge never cuts it), its spread the focus width alone.
     */
    const ringReach = async () => {
      await current.focus()
      return await current.evaluate((el) => {
        const shadow = getComputedStyle(el).boxShadow
        const spreads = [...shadow.matchAll(/0px 0px 0px (\d+)px inset/g)]
        return Math.max(...spreads.map((spread) => Number(spread[1])))
      })
    }

    expect(await ringReach()).toBe(2)
    await app.locator("html").evaluate((html) => html.setAttribute("data-cd-kontrast", "hoch"))
    expect(await ringReach()).toBe(3)
    const shadows = await app
      .locator("html")
      .evaluate((html) =>
        ["--shadow-1", "--shadow-2", "--shadow-3"].map((name) =>
          getComputedStyle(html).getPropertyValue(name).trim(),
        ),
      )
    expect(shadows).toEqual(["0 0 transparent", "0 0 transparent", "0 0 transparent"])
  })
})

/** The inline width a chat column gives a view (the before-shots' 760 px frame). */
const INLINE_WIDTH = 760

/** A frame narrow enough that the job table is wider than its region. */
const NARROW_WIDTH = 420

/**
 * Screenshots of the four 4 px strips just inside an element's box (top,
 * bottom, left, right), each without the corners: a focus indicator drawn
 * inside the box changes them along their whole length; one a clipping
 * wrapper cut away changes none, and one the pinned action column paints
 * over leaves the right side (and that column's stretch of the top and
 * bottom) unchanged (see {@link changedShare}).
 */
async function edgeStrips(page: Page, target: Locator): Promise<Buffer[]> {
  const box = await target.boundingBox()
  const table = await target.locator("table").boundingBox()
  if (!box || !table) throw new Error("the element has no box")
  // The box as the browser paints it: snapped to whole pixels.
  const left = Math.round(box.x)
  const top = Math.round(box.y)
  const right = Math.round(box.x + box.width)
  const bottom = Math.round(box.y + box.height)
  const band = 4
  const corner = 8
  // The sides along the table's rows only: below them a scrollbar may run,
  // which a ring under the pinned column would still change.
  const sideEnd = Math.min(bottom, Math.round(table.y + table.height)) - corner
  const strips = [
    { x: left + corner, y: top, width: right - left - 2 * corner, height: band },
    { x: left + corner, y: bottom - band, width: right - left - 2 * corner, height: band },
    { x: left, y: top + corner, width: band, height: sideEnd - top - corner },
    { x: right - band, y: top + corner, width: band, height: sideEnd - top - corner },
  ]
  return await Promise.all(strips.map((clip) => page.screenshot({ clip })))
}

/**
 * The share of a strip's length the focus changed: of its columns (`"x"`, a
 * top or bottom strip) or rows (`"y"`, a side), those with a pixel that
 * differs clearly between the two shots. The browser decodes the PNGs, so
 * the check needs no image library; a ring a positioned cell covers in part
 * leaves that part unchanged.
 */
async function changedShare(
  page: Page,
  before: Buffer,
  after: Buffer,
  along: "x" | "y",
): Promise<number> {
  return await page.evaluate(
    async ({ a, b, along }) => {
      const decode = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const context = canvas.getContext("2d")!
        context.drawImage(bitmap, 0, 0)
        return context.getImageData(0, 0, bitmap.width, bitmap.height)
      }
      const [shotA, shotB] = await Promise.all([decode(a), decode(b)])
      const lines = along === "x" ? shotA.width : shotA.height
      const across = along === "x" ? shotA.height : shotA.width
      let changed = 0
      for (let line = 0; line < lines; line++) {
        for (let step = 0; step < across; step++) {
          const [x, y] = along === "x" ? [line, step] : [step, line]
          const k = (y * shotA.width + x) * 4
          const diff =
            Math.abs(shotA.data[k] - shotB.data[k]) +
            Math.abs(shotA.data[k + 1] - shotB.data[k + 1]) +
            Math.abs(shotA.data[k + 2] - shotB.data[k + 2])
          if (diff > 60) {
            changed++
            break
          }
        }
      }
      return changed / lines
    },
    { a: before.toString("base64"), b: after.toString("base64"), along },
  )
}

/** Whether the view's own document scrolls sideways (a table that widened it). */
async function documentOverflow(app: FrameLocator) {
  return await app.locator("html").evaluate((html) => ({
    scrollWidth: html.scrollWidth,
    clientWidth: html.clientWidth,
  }))
}

test.describe("layout at the inline width (760 px, U2/U20, WCAG 1.4.10)", () => {
  test("the overview: no horizontal document scroll, the table in a named region", async ({
    page,
  }) => {
    const app = await openView(page, { width: INLINE_WIDTH })
    // At 760 px the unstated budget fits all three (448 px).
    await expectOverview(app, 3)
    const { scrollWidth, clientWidth } = await documentOverflow(app)
    expect(scrollWidth, "the document never scrolls sideways").toBeLessThanOrEqual(clientWidth)
    const region = app.getByRole("region", { name: DEFINITIONS_TABLE })
    await expect(region).toBeVisible()
    // Its rows open their process, so they take the keyboard's one stop, the region none.
    expect(await region.getAttribute("tabindex")).toBeNull()
    expect(await region.locator("tbody > tr").first().getAttribute("tabindex")).toBe("0")
    // The shell pads nothing: the head's and the view's bars run from edge to edge, the gutter of
    // the density roles (12 px, --cd-shell-rand) inside the view's bar and around each route's
    // content. The list's filter bar under its heading reaches the card's edges too, its field
    // in the gutter, on the content's edge.
    const frame = await app
      .locator('[data-slot="widget-shell"]')
      .first()
      .evaluate((shell) => {
        const box = shell.getBoundingClientRect()
        const span = (selector: string) =>
          [...shell.querySelectorAll<HTMLElement>(selector)].map((bar) => {
            const own = bar.getBoundingClientRect()
            return { left: own.left - box.left, right: box.right - own.right }
          })
        const pad = (el: Element) => getComputedStyle(el).paddingLeft
        return {
          padding: getComputedStyle(shell).paddingLeft,
          bars: span('[data-slot="cockpit-head"], [data-slot="view-bar"]'),
          barInsets: [...shell.querySelectorAll('[data-slot="view-bar"] > div')].map(pad),
          headInsets: [...shell.querySelectorAll('[data-slot="cockpit-head"]')].map(
            (head) => `${pad(head)} ${getComputedStyle(head).paddingRight}`,
          ),
          contents: [...shell.querySelectorAll('[data-slot="widget-content"].px-gutter')].map(pad),
          toolbars: span('[data-slot="toolbar"]'),
          fields: [
            ...shell.querySelectorAll('[data-slot="toolbar"] [data-slot="search-field"]'),
          ].map((field) => field.getBoundingClientRect().left - box.left),
        }
      })
    expect(frame.padding).toBe("0px")
    expect(frame.bars).toHaveLength(2)
    for (const bar of frame.bars) expect(bar).toEqual({ left: 0, right: 0 })
    expect(frame.barInsets).toEqual(["12px"])
    // The head's tabs start 8 px in, as a view's tab bar does; its end sits in the gutter.
    expect(frame.headInsets).toEqual(["8px 12px"])
    expect(frame.contents.length).toBeGreaterThan(0)
    for (const padding of frame.contents) expect(padding).toBe("12px")
    expect(frame.toolbars).toEqual([{ left: 0, right: 0 }])
    expect(frame.fields).toEqual([12])
  })

  test("the job panel: low-priority columns hide, the row actions stay pinned and reachable", async ({
    page,
  }) => {
    const app = await openView(page, { args: JOBS_ARGS, width: INLINE_WIDTH })
    const region = app.getByRole("region", { name: "Jobs", exact: true })
    await expect(region).toBeVisible({ timeout: 15_000 })
    const { scrollWidth, clientWidth } = await documentOverflow(app)
    expect(scrollWidth, "the document never scrolls sideways").toBeLessThanOrEqual(clientWidth)

    const layout = await region.evaluate((el) => {
      const head = el.querySelectorAll("thead th")
      const last = head[head.length - 1]
      const created = head[head.length - 2]
      const rowAction = el.querySelector("tbody tr > :last-child")
      return {
        createdDisplay: getComputedStyle(created).display,
        stickyHead: getComputedStyle(last).position,
        stickyCell: rowAction ? getComputedStyle(rowAction).position : "",
        actionRight: rowAction ? rowAction.getBoundingClientRect().right : 0,
        regionRight: el.getBoundingClientRect().right,
      }
    })
    expect(layout.createdDisplay, "the Created column hides below 768 px").toBe("none")
    expect(layout.stickyHead).toBe("sticky")
    expect(layout.stickyCell).toBe("sticky")
    // The action column ends inside the region, never past its right edge.
    expect(layout.actionRight).toBeLessThanOrEqual(layout.regionRight + 1)
  })

  test("a hovered row of a table with pinned actions fills from --accent, its pinned cell too", async ({
    page,
  }) => {
    const app = await openView(page, { args: JOBS_ARGS, width: INLINE_WIDTH })
    const region = app.getByRole("region", { name: "Jobs", exact: true })
    await expect(region).toBeVisible({ timeout: 15_000 })
    const hovered = region.locator("tbody tr").nth(1)
    await hovered.hover()
    const paint = () =>
      region.evaluate((el) => {
        const role = (name: string) => {
          const probe = document.createElement("div")
          probe.style.backgroundColor = `var(${name})`
          document.body.append(probe)
          const colour = getComputedStyle(probe).backgroundColor
          probe.remove()
          return colour
        }
        const [first, second] = [...el.querySelectorAll("tbody tr")]
        const fill = (row: Element) => ({
          row: getComputedStyle(row).backgroundColor,
          pinned: getComputedStyle(row.lastElementChild!).backgroundColor,
          position: getComputedStyle(row.lastElementChild!).position,
        })
        return {
          accent: role("--accent"),
          card: role("--card"),
          rest: fill(first),
          hovered: fill(second),
        }
      })
    // The row's colour eases in (transition-colors): read it once it has arrived.
    await expect
      .poll(async () => {
        const now = await paint()
        return now.hovered.row === now.accent
      })
      .toBe(true)
    const settled = await paint()
    expect(settled.accent).not.toBe(settled.card)
    // The hover fill wins over the pinned rows' surface, which sits in a lower cascade layer.
    expect(settled.hovered).toEqual({
      row: settled.accent,
      pinned: settled.accent,
      position: "sticky",
    })
    // A row at rest paints the table's surface, so its pinned cell covers what scrolls under it.
    expect(settled.rest).toEqual({ row: settled.card, pinned: settled.card, position: "sticky" })
  })

  test("a row's menu lies over the next rows' pinned cells: its entries take the clicks (U20)", async ({
    page,
  }) => {
    // The cockpit's head and the scope's segments leave room for thirteen rows at the default
    // 600 px fit (#396): an 800 px budget fits all sixteen jobs, so a middle row has a row under it.
    const app = await openView(page, { args: JOBS_ARGS, width: INLINE_WIDTH, maxHeight: 800 })
    await expectJobs(app, 16)
    // The stub's job-2 (never written), with job-3's row under it.
    const row = app.getByRole("row").filter({ hasText: "Card expired" })
    const next = app.getByRole("row").filter({ hasText: "Billing address unknown" })
    await expect(row).toBeVisible({ timeout: 15_000 })
    const more = row.getByRole("button", { name: /^More actions \(/ })
    expect(await more.getAttribute("aria-haspopup")).toBe("menu")
    await more.click()
    const menu = app.getByRole("menu")
    const items = menu.getByRole("menuitem")
    await expect(items).toHaveCount(2)

    // It opened downward, over the next row and its pinned action cell.
    const [menuBox, nextBox] = await Promise.all([menu.boundingBox(), next.boundingBox()])
    expect(menuBox && nextBox && menuBox.y + menuBox.height > nextBox.y + 4).toBe(true)
    // Every point of every entry is the entry's own: none is painted under a cell.
    const hits = await menu.evaluate((el) =>
      [...el.querySelectorAll('[role="menuitem"]')].flatMap((item) => {
        const box = item.getBoundingClientRect()
        return [0.1, 0.5, 0.9].map((share) => {
          const hit = document.elementFromPoint(
            box.left + box.width * share,
            box.top + box.height / 2,
          )
          return item.contains(hit) ? "entry" : `${hit?.tagName ?? "nothing"} ${hit?.textContent}`
        })
      }),
    )
    expect(hits, "a click on an entry reaches the entry").toEqual(hits.map(() => "entry"))

    // The keyboard: the focus starts on the first entry, the arrows move it,
    // Escape closes the menu and returns the focus to its button.
    await expect(items.first()).toBeFocused()
    await page.keyboard.press("ArrowDown")
    await expect(items.nth(1)).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(menu).toHaveCount(0)
    await expect(more).toBeFocused()

    // A click runs the entry (the hand-off goes to the chat) and closes the menu.
    await more.click()
    await menu.getByRole("menuitem", { name: "Draft ticket in chat" }).click()
    await expect(menu).toHaveCount(0)
    expect((await hostLog(page)).methods).toContain("ui/message")
  })

  test("a table wider than its region scrolls inside it: its last column comes into view", async ({
    page,
  }) => {
    const app = await openView(page, { args: JOBS_ARGS, width: NARROW_WIDTH })
    const region = app.getByRole("region", { name: "Jobs", exact: true })
    await expect(region).toBeVisible({ timeout: 15_000 })
    const { scrollWidth, clientWidth } = await documentOverflow(app)
    expect(scrollWidth, "the document never scrolls sideways").toBeLessThanOrEqual(clientWidth)
    // The last column (the row actions, which scroll with the row under 40rem) against the
    // region's right edge, at both ends of its scroll: without the region's own scroll it would
    // stay past that edge, out of reach.
    const lastColumn = (at: "start" | "end") =>
      region.evaluate((el, side) => {
        el.scrollLeft = side === "end" ? el.scrollWidth : 0
        const cells = [...el.querySelectorAll("tbody tr:first-child > *")].filter(
          (cell) => getComputedStyle(cell).display !== "none",
        )
        return {
          scrolled: el.scrollLeft,
          right: cells.at(-1)!.getBoundingClientRect().right,
          regionRight: el.getBoundingClientRect().left + el.clientLeft + el.clientWidth,
        }
      }, at)
    const start = await lastColumn("start")
    expect(start.right, "the table really overflows its region").toBeGreaterThan(
      start.regionRight + 1,
    )
    const end = await lastColumn("end")
    expect(end.scrolled, "the region itself scrolls").toBeGreaterThan(0)
    expect(end.right, "the last column scrolls into view").toBeLessThanOrEqual(end.regionRight + 1)
  })

  test("a job table that overflows a narrow region: its row actions scroll with the row, pinned from 40rem up only, so no column lies under them", async ({
    page,
  }) => {
    const app = await openView(page, { args: JOBS_ARGS, width: NARROW_WIDTH })
    const region = app.getByRole("region", { name: "Jobs", exact: true })
    await expect(region).toBeVisible({ timeout: 15_000 })
    const layout = await region.evaluate((el) => {
      const row = [...el.querySelectorAll("tbody tr:first-child > *")].filter(
        (cell) => getComputedStyle(cell).display !== "none",
      )
      const actions = row.at(-1)!
      return {
        overflows: el.scrollWidth > el.clientWidth,
        position: getComputedStyle(actions).position,
        under: row
          .slice(0, -1)
          .filter(
            (cell) => cell.getBoundingClientRect().right > actions.getBoundingClientRect().left + 1,
          ).length,
      }
    })
    expect(layout).toEqual({ overflows: true, position: "static", under: 0 })
  })

  test("keyboard focus on a table region shows inside its box (WCAG 2.4.7)", async ({ page }) => {
    // A region whose rows open nothing takes the keyboard's stop itself: an instance's variables
    // span the card at the inline width and in a narrow card.
    const INSTANCE = {
      engine: HEALTHY_ENGINE,
      view: "instance-detail",
      processInstanceId: "pi-invoice-42",
    }
    const views = [
      { scenario: { args: INSTANCE, width: INLINE_WIDTH }, name: "Process instance variables" },
      { scenario: { args: INSTANCE, width: NARROW_WIDTH }, name: "Process instance variables" },
    ]
    for (const { scenario, name } of views) {
      const app = await openView(page, scenario)
      // The tab by the keyboard, as a keyboard reader reaches the region (a click would leave the
      // next focus without its visible ring).
      const tab = app.getByRole("tab", { name: /^Variables/ }).first()
      await tab.focus({ timeout: 15_000 })
      await page.keyboard.press("Enter")
      await expect(tab).toHaveAttribute("aria-selected", "true")
      const region = app.getByRole("region", { name, exact: true })
      await expect(region).toBeVisible({ timeout: 15_000 })
      expect(await region.getAttribute("tabindex")).toBe("0")
      await region.scrollIntoViewIfNeeded()
      const before = await edgeStrips(page, region)
      await region.focus()
      expect(await region.evaluate((el) => el.matches(":focus-visible"))).toBe(true)
      const after = await edgeStrips(page, region)
      const sides = [
        ["top", "x"],
        ["bottom", "x"],
        ["left", "y"],
        ["right", "y"],
      ] as const
      for (const [i, [side, along]] of sides.entries()) {
        expect(
          await changedShare(page, before[i], after[i], along),
          `${name}: the ring shows along the whole ${side} edge`,
        ).toBeGreaterThanOrEqual(0.9)
      }
    }
    // The jobs' rows open their job's instance (A2): the first row takes the stop and the region
    // none, also in a narrow card, where the table overflows its region and scrolls; the focused
    // row draws its outline inside itself.
    for (const width of [INLINE_WIDTH, NARROW_WIDTH]) {
      const app = await openView(page, { args: JOBS_ARGS, width })
      const region = app.getByRole("region", { name: "Jobs", exact: true })
      await expect(region).toBeVisible({ timeout: 15_000 })
      const rows = region.locator("tbody > tr[data-row-target]")
      await expect(rows.first()).toBeVisible()
      expect(await region.getAttribute("tabindex")).toBeNull()
      expect(await rows.first().getAttribute("tabindex")).toBe("0")
      const overflows = await region.evaluate((el) => el.scrollWidth > el.clientWidth)
      expect(overflows, `at ${width} px: only the narrow card's table overflows`).toBe(
        width === NARROW_WIDTH,
      )
      await rows.first().focus()
      const ring = await rows.first().evaluate((el) => {
        const style = getComputedStyle(el)
        return {
          visible: el.matches(":focus-visible"),
          style: style.outlineStyle,
          width: parseFloat(style.outlineWidth),
          inside: parseFloat(style.outlineOffset) <= -parseFloat(style.outlineWidth),
        }
      })
      expect(ring, `at ${width} px`).toMatchObject({ visible: true, style: "solid", inside: true })
      expect(ring.width).toBeGreaterThanOrEqual(2)
    }
  })

  test("axe: the inline views pass WCAG 2.2 A/AA (light and dark)", async ({ page }) => {
    for (const [view, args, theme] of [
      ["overview", { engine: HEALTHY_ENGINE }, "light"],
      ["jobs", JOBS_ARGS, "light"],
      ["overview", { engine: HEALTHY_ENGINE }, "dark"],
      ["jobs", JOBS_ARGS, "dark"],
    ] as const) {
      const app = await openView(page, { args, theme, width: INLINE_WIDTH })
      await expect(app.getByRole("table").first()).toBeVisible({ timeout: 15_000 })
      const results = await new AxeBuilder({ page })
        .include("#app")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
        .analyze()
      const violations = results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5),
      }))
      expect(violations, `${view} (${theme})`).toEqual([])
    }
  })
})

/**
 * The cockpit opens where `engine_open_cockpit` resolved (#341 K43): this
 * deployment has two engines, so without an `engine` the user picks one; with
 * one, the cockpit is already on it (the engine its facts told the model), on
 * the start view the call names.
 */
test.describe("cockpit (engine_open_cockpit)", () => {
  test("opens on the `engine` argument, not on the picker", async ({ page }) => {
    const app = await openView(page, {
      tool: "engine_open_cockpit",
      args: { engine: HEALTHY_ENGINE },
    })
    await expect(app.getByLabel("Selected engine")).toHaveValue(HEALTHY_ENGINE, { timeout: 15_000 })
    await expect(app.getByRole("navigation", { name: "Cockpit sections" })).toBeVisible()
    await expect(app.getByRole("heading", { level: 1, name: "Operations Cockpit" })).toHaveCount(0)
  })

  test("opens on its start view: the head section current, no picker", async ({ page }) => {
    const app = await openView(page, { args: JOBS_ARGS })
    await expectJobs(app, 13)
    const sections = app.getByRole("navigation", { name: "Cockpit sections" })
    await expect(sections.getByRole("button", { name: "Jobs" })).toHaveAttribute(
      "aria-current",
      "page",
    )
    await expect(app.getByRole("heading", { level: 1, name: "Operations Cockpit" })).toHaveCount(0)
  })

  // #322 U15: the picker is the engine list, each engine's state in words in
  // its accessible name: an unreachable engine says so, never a grey dot.
  test("without one, shows the engine picker", async ({ page }) => {
    const app = await openView(page, { tool: "engine_open_cockpit", args: {} })
    await expect(app.getByRole("heading", { level: 1, name: "Operations Cockpit" })).toBeVisible({
      timeout: 15_000,
    })
    await expect(
      app.getByRole("button", { name: new RegExp(`^${HEALTHY_ENGINE}\\b`) }),
    ).toBeVisible()
    await expect(
      app.getByRole("button", { name: new RegExp(`^${BROKEN_ENGINE}\\b.*\\bunreachable$`) }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(app.getByLabel("Selected engine")).toHaveCount(0)
  })
})

/**
 * What the VS Code extension showed and the cockpit lacked: an instance names the element of
 * each incident and leads to its process, and the instance list's scopes count what each lists.
 */
test.describe("an instance and the instance list (engine_open_cockpit)", () => {
  test("an instance names each incident's element and leads to its process", async ({ page }) => {
    const errors = collectErrors(page)
    // The stub's one instance with open incidents (stub-engine.ts), no open task: the view
    // opens on its Incidents tab, in the unstated budget (fitted as 600 px).
    const app = await openView(page, {
      args: { engine: HEALTHY_ENGINE, view: "instance-detail", processInstanceId: "pi-invoice-42" },
    })
    const table = app.getByRole("region", { name: "Incidents of this instance" })
    await expect(table).toBeVisible({ timeout: 15_000 })
    await expect(table.getByRole("columnheader").first()).toHaveText("Activity")
    const elements = table.locator("tbody > tr > td:first-child")
    // The diagram's name leads with the id after it on one line; an element the diagram lacks
    // shows its id.
    await expect(elements).toHaveText(["Approve Invoice approveInvoice", "chargeCard"])
    // The bar carries the state and the open incidents, no facts block under it (V11): the view
    // with both 28 px rows is 564 px, inside the budget, so nothing is cut, no footer counts the
    // rows and the view does not scroll.
    await expect(table.locator("tfoot")).toHaveCount(0)
    await expect(app.locator("[data-inline-fit]")).toHaveAttribute("data-inline-fit", "fits")
    expect(await settledHeight(page, app)).toBeLessThanOrEqual(600)

    await app.getByRole("button", { name: "View process" }).click()
    await expect(app.getByRole("heading", { name: "Invoice Receipt" })).toBeVisible({
      timeout: 15_000,
    })
    await expect(app.getByRole("navigation", { name: "Breadcrumb" })).toContainText(
      "Invoice Receipt",
    )
    expect(errors).toEqual([])
  })

  test("the scopes count what each lists, whichever scope is checked", async ({ page }) => {
    // The realistic engine: 160 running instances, 54 with an incident, 10 suspended.
    const app = await openView(page, {
      hostEnv: REALISTIC_HOST_ENV,
      args: { engine: REALISTIC_ENGINE, view: "process-instances" },
    })
    // One radio group of segments (the webview's scope segments), each with its count.
    const scopes = app.getByRole("radiogroup", { name: "Show instances" })
    // Whole names: a substring would let 540 pass for 54 and 154 running for 54.
    const all = scopes.getByRole("radio", { name: /^All ?160$/ })
    // The label says why its count alarms, so the name is the label and the exact count, once.
    const withIncidents = scopes.getByRole("radio", { name: /^With incident ?54$/ })
    const suspended = scopes.getByRole("radio", { name: /^Suspended ?10$/ })
    await expect(all).toBeVisible({ timeout: 15_000 })
    await expect(withIncidents).toBeVisible()
    await expect(suspended).toBeVisible()
    await expect(app.getByText("160 running", { exact: true })).toBeVisible()
    // The count with an incident alarms by the danger icon, its number neutral (invariant 6).
    const alarm = withIncidents.locator("svg.lucide-circle-x")
    await expect(alarm).toBeVisible()
    const colours = await withIncidents.evaluate((segment) => ({
      number: getComputedStyle(segment.querySelector('[aria-hidden="true"]:not(svg)')!).color,
      icon: getComputedStyle(segment.querySelector("svg.lucide-circle-x")!).color,
    }))
    expect(colours.icon).not.toBe(colours.number)

    await withIncidents.click()
    await expect(app.getByText("54 running", { exact: true })).toBeVisible({ timeout: 15_000 })
    // Still the whole list and its suspended ones, not those that also have an incident.
    await expect(all).toBeVisible()
    await expect(suspended).toBeVisible()
    await expect(withIncidents).toHaveAttribute("aria-checked", "true")
    await expect(all).toHaveAttribute("aria-checked", "false")
    await expect(scopes).toHaveAttribute("aria-busy", "false")
    // A table this wide shows each incident's word beside its icon (only a narrow one drops it).
    const incident = app.locator("tbody [data-slot='state-label'][data-state='incident']").first()
    await expect(incident).toBeVisible()
    const word = await incident.locator("span").evaluate((el) => ({
      text: el.textContent,
      width: el.getBoundingClientRect().width,
    }))
    expect(word.text).toBe("Incident")
    expect(word.width).toBeGreaterThan(20)
  })

  test("With incident under a search counts and lists only the matches with an open incident", async ({
    page,
  }) => {
    // The realistic engine drops withIncident beside an OR query, as the engine does (#717): five
    // business keys hold CUST-121, three of them with an incident, none suspended.
    const app = await openView(page, {
      hostEnv: REALISTIC_HOST_ENV,
      args: { engine: REALISTIC_ENGINE, view: "process-instances" },
    })
    const scopes = app.getByRole("radiogroup", { name: "Show instances" })
    await expect(scopes.getByRole("radio", { name: /^All ?160$/ })).toBeVisible({ timeout: 15_000 })
    const search = app.getByRole("searchbox", { name: "Search instances by business key or ID" })
    await search.fill("CUST-121")
    const withIncidents = scopes.getByRole("radio", { name: /^With incident ?3$/ })
    await expect(scopes.getByRole("radio", { name: /^All ?5$/ })).toBeVisible({ timeout: 15_000 })
    await expect(withIncidents).toBeVisible()
    await expect(scopes.getByRole("radio", { name: /^Suspended ?0$/ })).toBeVisible()

    await withIncidents.click()
    await expect(app.getByText("3 running", { exact: true })).toBeVisible({ timeout: 15_000 })
    // The page's rows are those three in the list's order, each with its incident.
    const rows = app.locator("tbody > tr")
    await expect(rows).toHaveCount(3)
    for (const [at, key] of ["CUST-12105", "CUST-12147", "CUST-12189"].entries()) {
      await expect(rows.nth(at)).toContainText(key)
    }
    await expect(rows.locator("[data-slot='state-label'][data-state='incident']")).toHaveCount(3)
    await expect(withIncidents).toHaveAttribute("aria-checked", "true")
  })

  test("a phone-width chat shows each instance's state and its incident without scrolling sideways", async ({
    page,
  }) => {
    // The realistic engine's long keys and process names are wider than 400 px together: the
    // table scrolls sideways inside its region, the row actions with it (pinned from 40rem up).
    const app = await openView(page, {
      hostEnv: REALISTIC_HOST_ENV,
      args: { engine: REALISTIC_ENGINE, view: "process-instances" },
      width: 400,
    })
    const region = app.getByRole("region", { name: "Running instances", exact: true })
    await expect(region.getByRole("columnheader", { name: "State" })).toBeVisible({
      timeout: 15_000,
    })
    const placed = await region.evaluate((el) => {
      // The extent of what a node shows, its text included, not its cell's.
      const box = (node: Element) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        const rect = range.getBoundingClientRect()
        return { left: rect.left, right: rect.right }
      }
      const pinned = el.querySelector("tbody tr td:last-child")!
      return {
        heads: [...el.querySelectorAll("thead th")].map((th) => th.textContent),
        scrolls: el.scrollWidth > el.clientWidth,
        scrollLeft: el.scrollLeft,
        left: el.getBoundingClientRect().left,
        pinnedLeft: pinned.getBoundingClientRect().left,
        head: box(el.querySelector("thead th:nth-child(2)")!),
        // Each row's own state, running or suspended, the first label of its state cell.
        states: [...el.querySelectorAll("tbody tr td:nth-child(2) [data-slot='state-label']")]
          .filter((label) => label.getAttribute("data-state") !== "incident")
          .map(box),
        // An open incident beside it: in a region this narrow its icon alone, its word kept for a
        // screen reader and in its title.
        incidents: [
          ...el.querySelectorAll(
            "tbody tr td:nth-child(2) [data-slot='state-label'][data-state='incident']",
          ),
        ].map((label) => {
          const icon = label.querySelector("svg")!.getBoundingClientRect()
          const word = label.querySelector("span")!
          return {
            left: icon.left,
            right: icon.right,
            title: label.getAttribute("title"),
            word: word.textContent,
            wordInSight: word.getBoundingClientRect().width > 1,
          }
        }),
        rows: el.querySelectorAll("tbody tr").length,
      }
    })
    // The state right after the ids (the webview's order): the process name is what scrolls.
    expect(placed.heads.slice(0, 3)).toEqual(["Business key / ID", "State", "Process"])
    expect(placed.scrolls, "the table is wider than a phone").toBe(true)
    expect(placed.scrollLeft).toBe(0)
    // The State head and every row's state lie in view, clear of the row actions.
    expect(placed.states).toHaveLength(placed.rows)
    for (const state of [placed.head, ...placed.states]) {
      expect(state.left).toBeGreaterThanOrEqual(placed.left)
      expect(state.right).toBeLessThanOrEqual(placed.pinnedLeft)
    }
    // So does each open incident's icon, a suspended row's too; its word reads to a screen
    // reader and in its title, never under the actions.
    expect(placed.incidents.length).toBeGreaterThan(0)
    for (const incident of placed.incidents) {
      expect(incident.left).toBeGreaterThanOrEqual(placed.left)
      expect(incident.right).toBeLessThanOrEqual(placed.pinnedLeft)
      expect(incident).toMatchObject({ title: "Incident", word: "Incident", wordInSight: false })
    }
  })
})

/**
 * One row convention on every surface (owner direction 2026-11-18): in the chat as on a page and
 * in the webview, a table row opens what it names on a click or Enter, its further actions at its
 * end opening nothing. A row tells a screen reader what it opens and that Enter opens it, takes the
 * table's one tab stop and shows its focus inside its box.
 */
test.describe("a row opens on a click or Enter (one row convention)", () => {
  const INSTANCE = {
    engine: HEALTHY_ENGINE,
    view: "instance-detail",
    processInstanceId: "pi-invoice-42",
  }

  /** The stub's instance with its two open incidents, its incidents' table one row each. */
  async function incidentRow(app: FrameLocator) {
    const table = app.getByRole("region", { name: "Incidents of this instance" })
    const row = table.getByRole("row", { name: /^Incident at chargeCard, / })
    await expect(row).toBeVisible({ timeout: 15_000 })
    return row
  }

  test("a click on an incident's row opens it; the row holds no drill", async ({ page }) => {
    const app = await openView(page, { args: INSTANCE })
    const row = await incidentRow(app)
    await expect(app.getByRole("button", { name: /^Open/ })).toHaveCount(0)
    await row.getByRole("cell").first().click()
    await expect(app.getByRole("heading", { level: 1, name: "chargeCard" })).toBeVisible({
      timeout: 15_000,
    })
  })

  test("Enter on the focused row opens it: one tab stop, its focus drawn, its name and hint read", async ({
    page,
  }) => {
    const app = await openView(page, { args: INSTANCE })
    const row = await incidentRow(app)
    const rows = app
      .getByRole("region", { name: "Incidents of this instance" })
      .locator("tbody > tr[data-row-target]")
    expect(await rows.evaluateAll((all) => all.map((el) => el.getAttribute("tabindex")))).toEqual([
      "0",
      "-1",
    ])
    const hint = await row.evaluate(
      (el) => document.getElementById(el.getAttribute("aria-describedby") ?? "")?.textContent,
    )
    expect(hint).toBe("Enter opens the row, Ctrl or Cmd+C copies its ID.")
    // From the first row the arrow moves to the next: the focus, drawn inside the row.
    await rows.first().focus()
    await page.keyboard.press("ArrowDown")
    await expect(row).toBeFocused()
    const outline = await row.evaluate((el) => {
      const style = getComputedStyle(el)
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }
    })
    expect(outline.style).toBe("solid")
    expect(outline.width).toBeGreaterThanOrEqual(2)
    await page.keyboard.press("Enter")
    await expect(app.getByRole("heading", { level: 1, name: "chargeCard" })).toBeVisible({
      timeout: 15_000,
    })
  })

  test("a focused row's outline runs on over its pinned actions at 760 px", async ({ page }) => {
    const app = await openView(page, { args: INSTANCE, width: INLINE_WIDTH })
    const row = await incidentRow(app)
    const rows = app
      .getByRole("region", { name: "Incidents of this instance" })
      .locator("tbody > tr[data-row-target]")
    await rows.first().focus()
    await page.keyboard.press("ArrowDown")
    await expect(row).toBeFocused()
    const end = await row.evaluate((el) => {
      const cell = el.lastElementChild!
      const ring = getComputedStyle(cell, "::after")
      const outline = getComputedStyle(el)
      return {
        pinned: getComputedStyle(cell).position,
        ring: ring.position,
        style: ring.outlineStyle,
        colour: ring.outlineColor === outline.outlineColor,
        width: ring.outlineWidth === outline.outlineWidth,
        offset: ring.outlineOffset === outline.outlineOffset,
        // Its left side, one outline's width and a pixel before the cell, is clipped away.
        left:
          parseFloat(ring.left) === -parseFloat(outline.outlineWidth) - 1 &&
          ring.clipPath === `inset(0px 0px 0px ${parseFloat(outline.outlineWidth) + 1}px)`,
      }
    })
    // The pinned cell paints its surface over the row's outline, so it draws that part itself:
    // the same outline, its top, right and bottom running on from the row's.
    expect(end).toEqual({
      pinned: "sticky",
      ring: "absolute",
      style: "solid",
      colour: true,
      width: true,
      offset: true,
      left: true,
    })
    // Forced colours paint both in one system colour.
    await page.emulateMedia({ forcedColors: "active" })
    const forced = await row.evaluate(
      (el) =>
        getComputedStyle(el.lastElementChild!, "::after").outlineColor ===
        getComputedStyle(el).outlineColor,
    )
    expect(forced).toBe(true)
    await page.emulateMedia({ forcedColors: "none" })
    // Off focus it draws nothing.
    await page.keyboard.press("ArrowUp")
    const after = await row.evaluate(
      (el) => getComputedStyle(el.lastElementChild!, "::after").content,
    )
    expect(after).toBe("none")
  })

  test("the overview's process row opens its process on Enter", async ({ page }) => {
    const app = await openView(page, { args: { engine: HEALTHY_ENGINE }, width: INLINE_WIDTH })
    const region = app.getByRole("region", { name: DEFINITIONS_TABLE, exact: true })
    const row = region.getByRole("row", { name: "Process Invoice Receipt" })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await row.focus()
    await page.keyboard.press("Enter")
    await expect(app.getByRole("heading", { level: 1, name: "Invoice Receipt" })).toBeVisible({
      timeout: 15_000,
    })
  })

  test("an instance list's row opens its instance on a click", async ({ page }) => {
    const app = await openView(page, {
      hostEnv: REALISTIC_HOST_ENV,
      args: { engine: REALISTIC_ENGINE, view: "process-instances" },
    })
    const row = app
      .getByRole("region", { name: "Running instances", exact: true })
      .getByRole("row", { name: /^Instance / })
      .first()
    await expect(row).toBeVisible({ timeout: 15_000 })
    const name = (await row.getAttribute("aria-label"))!.replace(/^Instance /, "")
    await row.getByRole("cell").nth(1).click()
    // The realistic engine serves lists alone: the instance's route keeps its name as its heading.
    await expect(app.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 15_000 })
  })

  test("axe: an instance's incidents, rows that open, pass WCAG 2.2 A/AA", async ({ page }) => {
    const app = await openView(page, { args: INSTANCE })
    await incidentRow(app)
    const results = await new AxeBuilder({ page })
      .include("#app")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
      .analyze()
    expect(results.violations.map((v) => v.id)).toEqual([])
  })
})
