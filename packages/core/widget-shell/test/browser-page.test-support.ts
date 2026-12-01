import { mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { Browser, BrowserType, Frame } from "playwright"
import { afterAll, beforeAll } from "vitest"
import {
  BUNDLE,
  type BrowserBundle,
  buildBrowserBundle,
  RUNTIME,
} from "../scripts/browser-bundle.mjs"

/**
 * The browser page suites' bench (browser-page*.test.ts): a page without a build over the browser
 * bundle, as a Claude artifact runs one. The page's content in a skeleton like claude.ai's (its
 * reset sets the body in a 14px system font), with no file of its own, in one of two frames. A
 * chat's: on the frame's own origin under the content security policy a probe read in a claude.ai
 * chat on 2026-11-26 (pulse-ui's scripts/browser-bundle.mjs, pulse-ui-css.js). A published
 * artifact's: on the artifact's origin in a sandboxed frame (origin null) under its policy. Both
 * run scripts inline and from the CDN, load stylesheets only from the frame's own origin, inline
 * and from Google Fonts, and let no fetch, XHR or WebSocket reach the CDN. Its module imports
 * pulse-ui.js, pulse-ui-css.js and claude-artifact.js from a CDN's stand-in on another origin
 * with jsDelivr's layout and CORS, and `window.claude` is a frozen stand-in of the artifact
 * runtime as a probe verified it on 2026-11-25 (contract 0.2.99), which records every call.
 * Rendered in Chromium (the Playwright pin CI installs). Set PULSE_WIDGET_SHELL_BROWSER_SHOTS to
 * a folder to keep a screenshot of every case there.
 */

const CHAT = "http://claude.test"
const ARTIFACT = "http://artifact.test"
const CHAT_FRAME = "http://frame.claude.test"
export const NPM = "http://cdn.test/npm/"
/** pulse-ui's module whose import puts its stylesheet into the page, beside pulse-ui.js. */
export const STYLESHEET_MODULE = "pulse-ui-css.js"
export const TIMEOUT = { timeout: 60_000 }
const SHOTS = process.env.PULSE_WIDGET_SHELL_BROWSER_SHOTS

/** Where the page runs: a published artifact's frame, or a chat's. */
type FrameKind = "published" | "chat"

/** A frame the page runs in: its origin, its iframe's sandbox and its content security policy. */
interface ArtifactFrame {
  readonly origin: string
  readonly sandbox: string
  readonly csp: string
}

const FRAMES: Readonly<Record<FrameKind, ArtifactFrame>> = {
  published: {
    origin: ARTIFACT,
    sandbox: ' sandbox="allow-scripts"',
    csp: [
      "default-src 'none'",
      `script-src 'unsafe-inline' ${NPM}`,
      `style-src ${ARTIFACT} 'unsafe-inline' https://fonts.googleapis.com`,
      "font-src https://fonts.gstatic.com",
      "img-src data:",
      "connect-src 'none'",
    ].join("; "),
  },
  // The probe's policy, the frame's host as 'self' and the CDN's stand-in for jsDelivr's /npm/;
  // its origin was the frame's own, never null.
  chat: {
    origin: CHAT_FRAME,
    sandbox: "",
    csp: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: ${NPM}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob:",
      "font-src 'self' data: blob: https://fonts.gstatic.com",
      "connect-src 'self' blob: https://fonts.googleapis.com https://fonts.gstatic.com",
      "worker-src 'self' blob:",
      "form-action 'self'",
      "object-src 'none'",
      "base-uri 'self'",
    ].join("; "),
  },
}

/** When the stand-in's answers were read. */
const AS_OF = "2026-11-25T09:30:00.000Z"
const ZONE = "Europe/Berlin"

/** What the runtime's stand-in does at the page's first call, and on until a case changes it. */
export interface Behaviour {
  /** The runtime's refusal code per connector. */
  readonly refuse?: Readonly<Record<string, string>>
  /** The tool error every call answers, per connector. */
  readonly toolError?: Readonly<Record<string, string>>
}

/** A call the stand-in recorded, as the page made it. */
interface RecordedCall {
  readonly server: string
  readonly tool: string
  readonly args: Record<string, unknown>
  readonly options: unknown
}

/** The page's globals the stand-ins add. */
export interface Stubbed {
  readonly stub: { readonly calls: RecordedCall[]; readonly behaviour: Behaviour }
  readonly rootWrites: string[]
}

/**
 * The runtime's stand-in, a classic script before the page's content: `window.claude.use("mcp")`
 * resolves a frozen namespace whose `callTool(server, tool, args, options)` resolves the tool's
 * result with `payload` and rejects with a plain object `{ code, message, server }`, a tool's own
 * error as `tool_error` with its result.
 */
const runtimeStub = (behaviour: Behaviour) => `
(() => {
  const calls = []
  const behaviour = ${JSON.stringify(behaviour)}
  const answers = {
    engine_process_stats: { asOf: "${AS_OF}", now: { running: 1284 } },
    crm_count_accounts: { asOf: "${AS_OF}", accounts: 42 },
  }
  const mcp = Object.freeze({
    callTool(server, tool, args, options) {
      calls.push({ server, tool, args, options })
      const code = behaviour.refuse?.[server]
      if (code) return Promise.reject({ code, message: "The runtime refuses the call.", server })
      const text = behaviour.toolError?.[server]
      if (text) {
        const result = { isError: true, content: [{ type: "text", text }] }
        return Promise.reject({ code: "tool_error", message: text, server, result })
      }
      const data = answers[tool]
      const content = [{ type: "text", text: JSON.stringify(data) }]
      return Promise.resolve({ content, structuredContent: data, payload: data })
    },
  })
  const claude = Object.freeze({ use: (capability) => Promise.resolve(capability === "mcp" ? mcp : null) })
  Object.defineProperty(window, "claude", { value: claude, enumerable: true })
  Object.defineProperty(window, "stub", { value: Object.freeze({ calls, behaviour }) })
})()
`

/** Records every write of the page onto the root's theme: claude.ai's to make, never the page's. */
const ROOT_WATCH = `
window.rootWrites = []
new MutationObserver((records) => {
  for (const record of records) window.rootWrites.push(record.attributeName)
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-cd-theme", "class"] })
`

export interface Case {
  /** The page's content: what a person publishes, wrapped in the skeleton. */
  readonly content: string
  /** The root's data-theme, as claude.ai stamps an explicit choice; none for "system". */
  readonly theme?: "light" | "dark"
  readonly os: "light" | "dark"
  /** The browser's language; default en-US. */
  readonly locale?: string
  /** The runtime's stand-in; none for a page outside an artifact. */
  readonly runtime?: Behaviour
  /** The frame the page runs in; default a published artifact's. */
  readonly frame?: FrameKind
  /** Whether a console message is one the case expects (React's report of a caught throw). */
  readonly expected?: (message: string) => boolean
}

/** The page's document: claude.ai's skeleton around its content, the stand-ins first. */
const artifactDocument = ({ content, theme, runtime }: Case) => `<!doctype html>
<html lang="en"${theme === undefined ? "" : ` data-theme="${theme}"`}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<style>:root{color-scheme:light}body{margin:0;font:14px system-ui}</style>
<script>${ROOT_WATCH}</script>
${runtime === undefined ? "" : `<script>${runtimeStub(runtime)}</script>`}
</head>
<body>
${content}
</body>
</html>
`

/** The chat around the artifact's frame. */
const chatPage = ({ origin, sandbox }: ArtifactFrame) => `<!doctype html>
<html><body style="margin:0">
<iframe title="Artifact"${sandbox} src="${origin}/index.html" style="width:1240px;height:900px;border:0"></iframe>
</body></html>`

let bundle: BrowserBundle
let browser: Browser
/** The CDN's files, by their path under /npm/. */
let cdn: Record<string, string>

/**
 * Builds the bundle and launches `chromium`, Playwright's, before a suite's cases, and closes it
 * after them. The suite imports it itself, so the suite says it renders in Chromium
 * (scripts/verification-claims.test.mjs reads a test file's import).
 */
export function setUpArtifactPages(chromium: BrowserType): void {
  beforeAll(async () => {
    ;[bundle, browser] = await Promise.all([buildBrowserBundle(), chromium.launch()])
    const { dir, version } = bundle.runtime
    const pulseUi = (file: string) => ({
      [`@miragon/pulse-ui@${version}/dist/browser/${file}`]: readFileSync(join(dir, file), "utf8"),
    })
    cdn = {
      ...pulseUi(RUNTIME),
      ...pulseUi(STYLESHEET_MODULE),
      ...pulseUi("lucide.js"),
      [`@miragon/pulse-widget-shell@${version}/dist/browser/${BUNDLE}`]: bundle.files[BUNDLE] ?? "",
    }
  }, 60_000)

  afterAll(async () => {
    await browser.close()
  })
}

/** The release both bundles are of, as a page names it in its imports. */
export const runtimeVersion = (): string => bundle.runtime.version

/** The artifact in a fresh context, with what went wrong on it: an error, a request elsewhere. */
export async function open(page: Case) {
  const context = await browser.newContext({
    colorScheme: page.os,
    locale: page.locale ?? "en-US",
    timezoneId: ZONE,
    viewport: { width: 1240, height: 900 },
  })
  const tab = await context.newPage()
  const problems: string[] = []
  tab.on("pageerror", (error) => problems.push(error.message))
  tab.on("console", (message) => {
    const text = message.text()
    if (page.expected?.(text) === true) return
    if (message.type() === "error" || message.type() === "warning") problems.push(text)
  })
  const frame = FRAMES[page.frame ?? "published"]
  await tab.route("**/*", (route) => {
    const url = route.request().url()
    if (url === `${CHAT}/`)
      return route.fulfill({ body: chatPage(frame), contentType: "text/html" })
    if (url === `${frame.origin}/index.html`) {
      const headers = { "content-security-policy": frame.csp }
      return route.fulfill({ body: artifactDocument(page), contentType: "text/html", headers })
    }
    const file = url.startsWith(NPM) ? cdn[url.slice(NPM.length)] : undefined
    if (file === undefined) {
      problems.push(`requested ${url}`)
      return route.abort()
    }
    const headers = { "access-control-allow-origin": "*" }
    return route.fulfill({ body: file, contentType: "text/javascript", headers })
  })
  await tab.goto(`${CHAT}/`)
  const artifact = tab.frames().find((each) => each.url() === `${frame.origin}/index.html`)
  if (artifact === undefined) throw new Error("the chat shows no artifact")
  const shot = async (name: string) => {
    if (!SHOTS) return
    mkdirSync(SHOTS, { recursive: true })
    await tab.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })
  }
  return { frame: artifact, problems, shot, close: () => context.close() }
}

/** The calls the runtime's stand-in recorded. */
export const callsOf = (frame: Frame) =>
  frame.evaluate(() => (window as unknown as Stubbed).stub.calls)

/** The stroke of each Lucide icon the page shows, as `selector` finds them. */
export const strokesOf = (frame: Frame, selector: string) =>
  frame
    .locator(selector)
    .evaluateAll((icons) => icons.map((icon) => icon.getAttribute("stroke-width")))

/** The page's text, as a reader sees it. */
export const textOf = (frame: Frame) => frame.locator("body").innerText()

/** The body's ground and text as the browser computes them, and the root as the page left it. */
export const looks = (frame: Frame) =>
  frame.evaluate(() => {
    const body = getComputedStyle(document.body)
    const root = document.documentElement
    return {
      background: body.backgroundColor,
      color: body.color,
      size: body.fontSize,
      theme: root.getAttribute("data-theme"),
      dark: root.classList.contains("dark"),
      scheme: root.style.colorScheme,
      writes: (window as unknown as Stubbed).rootWrites,
    }
  })

export const LIGHT = { background: "rgb(249, 247, 247)", color: "rgb(29, 29, 29)" }
export const DARK = { background: "rgb(29, 29, 29)", color: "rgb(255, 255, 255)" }

/** The cache a first read and a refreshed read hand the runtime. */
export const FIRST = { cache: { staleTime: 30_000, gcTime: 600_000 } }
export const REFRESHED = { cache: { staleTime: 0, gcTime: 600_000, refresh: true } }
export const STATS = { processDefinitionKey: "orders", bucket: "day", timeZone: ZONE }

/**
 * The suite's own page of two connectors with `tiles` (`{ name, readKey, read, value }` as script
 * source): `stats` reads Pulse's `engine_process_stats`, `accounts` the second connector's
 * `crm_count_accounts`, and `pulse` names the tiles that stand behind Pulse's gate.
 */
export const tilesPage = ({ pulse, other }: { readonly pulse: string; readonly other: string }) =>
  `
<div id="root"></div>
<script type="module">
  import * as ui from "${NPM}@miragon/pulse-ui@VERSION/dist/browser/pulse-ui.js"
  import "${NPM}@miragon/pulse-ui@VERSION/dist/browser/pulse-ui-css.js"
  import { Activity } from "${NPM}@miragon/pulse-ui@VERSION/dist/browser/lucide.js"
  import { mountClaudeArtifact, PageGate, useSectionRead } from "${NPM}@miragon/pulse-widget-shell@VERSION/dist/browser/claude-artifact.js"

  const h = ui.createElement
  const stats = (reader) => reader.call("engine_process_stats", { processDefinitionKey: "orders", bucket: "day", timeZone: reader.timeZone })
  const accounts = (reader) => reader.call("crm_count_accounts", {}, { connector: "Acme CRM" })

  function Tile({ name, readKey, read, value }) {
    const section = useSectionRead(readKey, read)
    return h(ui.Panel, { title: name }, h(ui.SectionState, { state: section.state, onRetry: section.retry }, (data) =>
      h("output", { "data-tile": name }, ui.formatCount(value(data)))))
  }

  function App() {
    return h("main", { className: "flex flex-col gap-section p-gutter" },
      h("h1", null, h(Activity, { "aria-hidden": true, "data-slot": "page-icon" }), "Orders and accounts"),
      h(ui.SectionStateGroup, null,
        h(PageGate, { connector: "Pulse" }, ${pulse}),
        ${other}))
  }

  mountClaudeArtifact(App, { connector: "Pulse" })
</script>
`.replaceAll("@VERSION", `@${runtimeVersion()}`)
