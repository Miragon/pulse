// Screenshots of the page on the fixtures before you publish: `pnpm shot [-- --locale de]`.
//
// Builds the page on the fixtures (`vite build --mode fixtures` into shots/dist, a dist/ the
// repo's stylesheet scans skip), serves it in the skeleton a Claude artifact wraps a page in
// (index.html), and takes full-page screenshots with Playwright's Chromium in light
// (data-theme="light"), dark (data-theme="dark") and with no data-theme and the OS in dark, each
// at 1240 and 390 px, plus one with a failing section, into shots/. The clock and the time zone
// are the recording's and the locale is fixed, so two runs differ only where the page does. A
// page that scrolls sideways (WCAG 1.4.10: a table scrolls in its own region, the page never)
// fails the run after every screenshot is written, naming each one. Needs Chromium once:
// `pnpm exec playwright install --with-deps chromium`. Where Playwright cannot download it, an
// installed Chrome or Chromium takes its place: `CHROME_PATH=/path/to/chrome pnpm shot`.
import { readFileSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { createServer } from "node:http"
import { extname, join } from "node:path"
import { parseArgs } from "node:util"
import { chromium } from "playwright"
import { build } from "vite"
import { pageKeyOf } from "../fixtures/fixture.ts"
import * as config from "../src/page.config.ts"
import { PAGE_TOOLS } from "../src/page.config.ts"

const ROOT = new URL("..", import.meta.url).pathname
const SITE = join(ROOT, "shots/dist")
const OUT = join(ROOT, "shots")

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: { locale: { type: "string", default: "en" } },
})
const language = values.locale.toLowerCase().startsWith("de") ? "de" : "en"
const locale = language === "de" ? "de-DE" : "en-US"

/** Each screenshot: its theme on <html>, the OS's scheme, the width, the fixture's failing tools. */
const SHOTS = [
  { name: "light", theme: "light", os: "light" },
  { name: "dark", theme: "dark", os: "light" },
  { name: "os-dark", theme: null, os: "dark" },
].flatMap((shot) => [1240, 390].map((width) => ({ ...shot, width, fail: "" })))
SHOTS.push({
  name: "failure",
  theme: "light",
  os: "light",
  width: 1240,
  // The first tool of the variant's, the one its key figures read.
  fail: PAGE_TOOLS[0],
})

await build({ root: ROOT, mode: "fixtures", logLevel: "warn" })

const skeleton = readFileSync(join(ROOT, "index.html"), "utf8")
const page = readFileSync(join(SITE, "index.html"), "utf8")
const TYPES = { ".js": "text/javascript", ".css": "text/css" }
/**
 * The browser's clock and time zone: the fixture's recording time and zone, as the page's engine
 * reads them, so the chart's days are the recorded ones and its labels name them.
 */
const { asOf, timeZone } = JSON.parse(
  readFileSync(join(ROOT, `fixtures/${pageKeyOf(config)}.json`), "utf8"),
)

/**
 * The theme a request names, as one of the literals Claude stamps on <html>: null (no theme, the
 * page follows the OS), "light" or "dark"; anything else is undefined, and the request is refused.
 * The page writes the literal, never the request's text.
 */
function themeOf(requested) {
  if (requested === null) return null
  if (requested === "light") return "light"
  if (requested === "dark") return "dark"
  return undefined
}

/** The page in the artifact's skeleton, `data-theme` on <html> as Claude stamps it. */
function documentFor(theme) {
  const html = skeleton.replace("<!-- artifact-page -->", page)
  return theme === null ? html : html.replace("<html>", `<html data-theme="${theme}">`)
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost")
  if (url.pathname === "/") {
    const theme = themeOf(url.searchParams.get("theme"))
    if (theme === undefined) {
      response.writeHead(400).end()
      return
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
    response.end(documentFor(theme))
    return
  }
  const type = TYPES[extname(url.pathname)]
  if (type === undefined || url.pathname.includes("..")) {
    response.writeHead(404).end()
    return
  }
  try {
    const body = readFileSync(join(SITE, url.pathname))
    response.writeHead(200, { "content-type": type }).end(body)
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise((ready) => server.listen(0, "127.0.0.1", ready))
const address = server.address()
const base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`

await mkdir(OUT, { recursive: true })
/** An installed Chrome or Chromium where Playwright's own cannot be downloaded (`CHROME_PATH`). */
const executablePath = process.env.CHROME_PATH || undefined
const browser = await chromium.launch({ executablePath })
/** The screenshots whose page is wider than the window, each with both widths. */
const sideways = []
try {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: shot.os,
      locale,
      timezoneId: timeZone,
      reducedMotion: "reduce",
    })
    const tab = await context.newPage()
    const problems = []
    tab.on("pageerror", (error) => problems.push(error.message))
    tab.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text())
    })
    await tab.clock.setFixedTime(new Date(asOf))
    const query = new URLSearchParams({ lang: locale })
    if (shot.theme !== null) query.set("theme", shot.theme)
    if (shot.fail) query.set("fail", shot.fail)
    await tab.goto(`${base}/?${query.toString()}`)
    // A load that fails nothing shows its sections, one that fails a tool says so. An engine
    // variant's page draws its diagram once bpmn-js has, on a failure only where its reads still
    // answer (the dashboard's, not the process screen's); the `connector` page draws none.
    await tab.waitForSelector(shot.fail ? '[role="alert"]' : "main", { timeout: 15_000 })
    await tab.waitForFunction(() => document.querySelector('[aria-busy="true"]') === null)
    if ((await tab.$('[data-slot="bpmn-diagram"]')) !== null) {
      const drawn = tab.waitForSelector(".djs-container svg", {
        timeout: shot.fail ? 5_000 : 15_000,
      })
      await (shot.fail ? drawn.catch(() => undefined) : drawn)
    }
    await tab.evaluate(() => document.fonts.ready)
    await tab.waitForTimeout(300)
    const name = `${language}-${shot.name}-${String(shot.width)}.png`
    await tab.screenshot({ path: join(OUT, name), fullPage: true })
    console.log(`shots/${name}`)
    for (const problem of problems) console.warn(`  the page logged: ${problem}`)
    const { wide, room } = await tab.evaluate(() => ({
      wide: document.documentElement.scrollWidth,
      room: document.documentElement.clientWidth,
    }))
    if (wide > room) sideways.push(`shots/${name}: ${String(wide)} px wide in ${String(room)} px`)
    await context.close()
  }
} finally {
  await browser.close()
  server.close()
}
if (sideways.length > 0) {
  console.error("The page scrolls sideways; a wide table scrolls in its own region (DataTable):")
  for (const line of sideways) console.error(`  ${line}`)
  process.exitCode = 1
}
