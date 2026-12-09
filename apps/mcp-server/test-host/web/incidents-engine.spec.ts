import { expect, test, type Page } from "@playwright/test"
import { BUSY_ENGINE, C8_ENGINE } from "../engines.js"
import {
  collectErrors,
  engineReadsOf,
  expectNoAxeFinding,
  navEntry,
  recordCalls,
  rendered,
  sectionEntry,
  signIn,
} from "./web-sim.js"

/**
 * An engine's incidents on the web app since #671 S7b (the design's 2.1, 2.2, 2.5 and 2.12), on the
 * `incidents` deployment (incidents.spec.ts names its engines): the engine's section Incidents
 * opens the incident screen narrowed to the engine, which reads that engine alone and is current
 * there, its bar naming the engine's own web app; the Engine filter moves the address between the
 * engine's and `/app/incidents` in a new entry, the focus kept at the select, Back marking the
 * engine's section again; a cause's old address gives way to the screen's own in its entry, which
 * a reload keeps, and a cause opened there stays at the engine's address. In German, dark, at
 * 320 px the page never scrolls sideways, and axe finds nothing, on Camunda 7 and on Camunda 8.
 * Camunda 8's own journey from its incidents to an instance and back: camunda8-screens.spec.ts.
 */

const FEED = "engine_screen_causes_data"
const INCIDENTS = `/app/engines/${BUSY_ENGINE}/incidents`

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const causes = (page: Page, name = "Incidents by cause") => page.getByRole("table", { name })

/** The path and query the page's address shows. */
const here = (page: Page) => {
  const url = new URL(page.url())
  return `${url.pathname}${url.search}`
}

/** The entries of the tab's history. */
const entries = (page: Page) => page.evaluate(() => history.length)

/** Whether the page scrolls sideways: no view may widen it (WCAG 1.4.10). */
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

test.describe("an engine's incidents", () => {
  test("open from its section narrowed to it, and the Engine filter moves the address in a new entry, the focus kept", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, `/app/engines/${BUSY_ENGINE}`, { deployment: "incidents" })
    await expect(heading(page)).toHaveText(BUSY_ENGINE, { timeout: 15_000 })
    await sectionEntry(page, "Incidents").click()
    await expect(heading(page)).toHaveText(`${BUSY_ENGINE} · Incidents`, { timeout: 15_000 })
    await expect(heading(page)).toBeFocused()
    expect(here(page)).toBe(INCIDENTS)
    await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    await expect(navEntry(page, "Incidents").first()).not.toHaveAttribute("aria-current")
    await expect(causes(page)).toBeVisible({ timeout: 30_000 })
    // It reads the engine alone, and starts no cockpit.
    expect(new Set(engineReadsOf(calls, FEED))).toEqual(new Set([BUSY_ENGINE]))
    expect(calls.map((call) => call.name)).not.toContain("engine_open_cockpit")
    // Its bar names the engine's own web app once the engine answered (2.9), every engine's none.
    const webApp = page
      .locator("[data-slot=view-bar]")
      .getByRole("link", { name: /^Open in .+ \(opens in a new tab\)$/ })
    await expect(webApp).toHaveCount(1, { timeout: 15_000 })

    const engine = page.getByRole("combobox", { name: "Engine" })
    await expect(engine).toHaveValue(BUSY_ENGINE)
    const start = await entries(page)
    await engine.focus()
    await engine.selectOption("")
    await expect(page).toHaveURL(/\/app\/incidents$/)
    await expect(heading(page)).toHaveText("Incidents", { timeout: 15_000 })
    expect(await entries(page)).toBe(start + 1)
    await expect(engine).toBeFocused()
    await expect(navEntry(page, "Incidents").first()).toHaveAttribute("aria-current", "page")
    await expect.poll(() => new Set(engineReadsOf(calls, FEED)).has(C8_ENGINE)).toBe(true)
    await expect(webApp).toHaveCount(0)

    await page.goBack()
    await expect(heading(page)).toHaveText(`${BUSY_ENGINE} · Incidents`, { timeout: 15_000 })
    expect(here(page)).toBe(INCIDENTS)
    await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    await rendered(page)
    await expectNoAxeFinding(page)
    expect(errors.filter((error) => !/503|Failed to load resource/.test(error))).toEqual([])
  })

  test("a cause's old address gives way to the screen's own, which a reload keeps, and a cause opened there stays on the engine", async ({
    page,
  }) => {
    const narrowed = `${INCIDENTS}?element=charge&type=failedJob`
    await signIn(page, `${INCIDENTS}/cause?activity=charge&type=failedJob`, {
      deployment: "incidents",
    })
    await expect(heading(page)).toHaveText(`${BUSY_ENGINE} · Incidents`, { timeout: 15_000 })
    expect(here(page)).toBe(narrowed)
    const row = causes(page)
      .getByRole("row", { name: /^Failed job at charge in /i })
      .first()
    await expect(row).toBeVisible({ timeout: 30_000 })
    await page.reload()
    await expect(heading(page)).toHaveText(`${BUSY_ENGINE} · Incidents`, { timeout: 15_000 })
    expect(here(page)).toBe(narrowed)
    await expect(row).toBeVisible({ timeout: 30_000 })

    await row.click()
    await expect(heading(page)).toHaveText(/^charge$/i, { timeout: 15_000 })
    expect(here(page)).toMatch(
      new RegExp(`^${INCIDENTS}\\?process=[^&]+&element=charge&type=failedJob&signature=`),
    )
    await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    await expect(
      causes(page, "Incidents with this cause")
        .getByRole("row", { name: /^Incident in instance/ })
        .first(),
    ).toBeVisible({ timeout: 15_000 })
    await rendered(page)
    await expectNoAxeFinding(page)
  })
})

test.describe("an engine's incidents in German and dark on a phone", () => {
  for (const [engine, row] of [
    [BUSY_ENGINE, /^Fehlgeschlagener Job /],
    [C8_ENGINE, /Order fulfillment/],
  ] as const) {
    test(`fit 320 px without scrolling sideways on ${engine}`, async ({ browser }) => {
      const context = await browser.newContext({
        locale: "de-DE",
        colorScheme: "dark",
        viewport: { width: 320, height: 760 },
      })
      try {
        const page = await context.newPage()
        await signIn(page, `/app/engines/${engine}/incidents`, { deployment: "incidents" })
        await expect(heading(page)).toHaveText(`${engine} · Incidents`, { timeout: 15_000 })
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
        const table = causes(page, "Incidents nach Ursache")
        await expect(table.getByRole("row", { name: row }).first()).toBeVisible({
          timeout: 30_000,
        })
        await expect(page.getByRole("combobox", { name: "Engine" })).toHaveValue(engine)
        // The engine's own web app in the bar (the cluster's Operate as its profile names it), its
        // label hidden at this width, its name kept.
        await expect(page.locator("[data-slot=view-bar] a[target=_blank]")).toHaveCount(1, {
          timeout: 15_000,
        })
        await rendered(page)
        expect(await scrollsSideways(page)).toBe(false)
        await expectNoAxeFinding(page)
      } finally {
        await context.close()
      }
    })
  }
})
