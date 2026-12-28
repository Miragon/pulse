import { expect, test, type Page } from "@playwright/test"
import {
  BROKEN_ENGINE,
  BUSY_ENGINE,
  C8_ENGINE,
  HEALTHY_ENGINE,
  REFUSED_C8_ENGINE,
} from "../engines.js"
import {
  collectErrors,
  engineReadsOf,
  expectNoAxeFinding,
  navEntry,
  recordCalls,
  rendered,
  signIn,
} from "./web-sim.js"

/**
 * The web app's incident screen over every engine (#671 S7a, D10 point 11) at `/app/incidents`, on
 * the `incidents` deployment: the request-count goldens' medium Camunda 7 world (`busy`, whose read
 * of thousands of open root incidents stops at 2,000), test:host's Camunda 8 cluster (one incident,
 * read whole), the engine that answers 503 and a refused Camunda 8 profile. Each engine is read in
 * its own call; a group past a stopped read is a lower bound (≥), a process holding more than its
 * read a foot of its own; the engine that failed is its own strip with a Try again that reads it
 * alone, the refused profile its strip in the server's words without one. A cause opens in a new
 * entry with its incidents, Back returns to the list. A Camunda 7 cause or type asked of every
 * engine is no incident on the cluster, which counts as read, never a strip of its own. In German,
 * dark, at 390 and 320 px the page never scrolls sideways, and axe finds nothing; a server whose
 * engine holds no incident says so.
 */

const FEED = "engine_screen_causes_data"

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const causes = (page: Page) => page.getByRole("table", { name: "Incidents by cause" })
const strip = (page: Page, text: string) =>
  page.locator("[data-slot=status-strip]", { hasText: text })

/** The path and query the page's address shows. */
const here = (page: Page) => {
  const url = new URL(page.url())
  return `${url.pathname}${url.search}`
}

/** Whether the page scrolls sideways: no view may widen it (WCAG 1.4.10). */
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

test.describe("the incident screen across engines", () => {
  test("opens from the entry under Start without a reload, its heading focused, the entry current", async ({
    page,
  }) => {
    await signIn(page, "/app", { deployment: "incidents" })
    await expect(heading(page)).toHaveText("All engines", { timeout: 15_000 })
    await page.evaluate(() => ((window as { pulseMark?: number }).pulseMark = 1))
    // The entry under Start comes before any engine's section of the same name.
    await navEntry(page, "Incidents").first().click()
    await expect(heading(page)).toHaveText("Incidents", { timeout: 15_000 })
    expect(here(page)).toBe("/app/incidents")
    await expect(heading(page)).toBeFocused()
    await expect(navEntry(page, "Incidents").first()).toHaveAttribute("aria-current", "page")
    expect(await page.evaluate(() => (window as { pulseMark?: number }).pulseMark)).toBe(1)
    await expect(page).toHaveTitle("Incidents · Pulse")
  })

  test("groups each engine's newest incidents, a stopped read a lower bound, each failure its own strip", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, "/app/incidents", { deployment: "incidents" })
    await expect(heading(page)).toHaveText("Incidents", { timeout: 15_000 })
    await expect(navEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    await expect(causes(page)).toBeVisible({ timeout: 30_000 })
    // The Camunda 7 engine's read stopped: its causes are grouped from its newest, lower bounds.
    await expect(
      page.getByText("Grouped from each engine's newest incidents, ≥ where a read stopped."),
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      causes(page)
        .getByText(/^Only the newest \d[\d,]* of this process/)
        .first(),
    ).toBeVisible()
    await expect(
      causes(page).locator("[data-part=cause-count][data-at-least]").first(),
    ).toBeVisible()
    // The cluster's one incident, read whole, in its own type's words.
    await expect(
      causes(page).getByRole("row", { name: /^Job no retries at .+ in Order fulfillment: / }),
    ).toBeVisible()
    // The engine that answers 503 says so with a Try again; the refused profile in the server's
    // words, without one.
    const down = strip(page, `${BROKEN_ENGINE} couldn't be read`)
    await expect(down).toBeVisible()
    await expect(down.getByRole("button", { name: "Try again" })).toBeVisible()
    const refused = strip(page, `${REFUSED_C8_ENGINE} couldn't be read`)
    await expect(refused).toContainText(`Engine ${REFUSED_C8_ENGINE} cannot be used`)
    await expect(refused.getByRole("button", { name: "Try again" })).toHaveCount(0)
    // Each engine read apart, by its name alone; the refused profile read nothing of.
    expect([...new Set(engineReadsOf(calls, FEED))].sort()).toEqual(
      [BROKEN_ENGINE, BUSY_ENGINE, C8_ENGINE].sort(),
    )
    // Try again reads the engine that failed, and no other. The page reads it once more by itself
    // first, and pressed while that read is out, Try again joins it, so the reads settle before.
    await expect(page.locator("main [aria-busy=true]")).toHaveCount(0, { timeout: 15_000 })
    const before = engineReadsOf(calls, FEED).filter((engine) => engine !== BROKEN_ENGINE).length
    const reads = engineReadsOf(calls, FEED).filter((engine) => engine === BROKEN_ENGINE).length
    await down.getByRole("button", { name: "Try again" }).click()
    await expect
      .poll(() => engineReadsOf(calls, FEED).filter((engine) => engine === BROKEN_ENGINE).length)
      .toBeGreaterThan(reads)
    expect(engineReadsOf(calls, FEED).filter((engine) => engine !== BROKEN_ENGINE)).toHaveLength(
      before,
    )
    expect(
      calls
        .map((call) => call.name)
        .filter((name) => !/^engine_(screen_|bpmn_|list_engines)/.test(name)),
    ).toEqual([])
    await rendered(page)
    await expectNoAxeFinding(page)
    expect(errors.filter((error) => !/503|Failed to load resource/.test(error))).toEqual([])
  })

  test("opens a cause in a new entry, its incidents newest first, and Back returns to the list", async ({
    page,
  }) => {
    await signIn(page, "/app/incidents", { deployment: "incidents" })
    // The element by its name once its diagram is read, by its id until then.
    const row = causes(page)
      .getByRole("row", { name: /^Failed job at charge in /i })
      .first()
    await expect(row).toBeVisible({ timeout: 30_000 })
    await row.click()
    await expect(heading(page)).toHaveText(/^charge$/i, { timeout: 15_000 })
    expect(here(page)).toMatch(
      /^\/app\/incidents\?process=[^&]+&element=charge&type=failedJob&signature=/,
    )
    await expect(navEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    const rows = page.getByRole("table", { name: "Incidents with this cause" }).getByRole("row", {
      name: /^Incident in instance/,
    })
    await expect(rows.first()).toBeVisible({ timeout: 15_000 })
    // The cluster holds no Camunda 7 type: it counts as read, with none, never a strip.
    await expect(page.locator("[data-part=cause-engines-read]")).toHaveText(
      "Counted on 2 of 4 engines.",
      { timeout: 15_000 },
    )
    await expect(strip(page, `${C8_ENGINE} couldn't be read`)).toHaveCount(0)
    await expect(page.getByRole("link", { name: "Where else this message fails" })).toBeVisible()
    await rendered(page)
    await expectNoAxeFinding(page)
    await page.goBack()
    await expect(heading(page)).toHaveText("Incidents")
    await expect(causes(page)).toBeVisible()
  })

  test("shows a process alone in a new entry, and reads past a stopped read with Show older in the same entry", async ({
    page,
  }) => {
    await signIn(page, "/app/incidents", { deployment: "incidents" })
    const show = causes(page).getByRole("link", { name: "Show this process alone" }).first()
    await expect(show).toBeVisible({ timeout: 30_000 })
    const start = await page.evaluate(() => history.length)
    await show.click()
    await expect(page).toHaveURL(/\/app\/incidents\?process=[^&]+$/)
    expect(await page.evaluate(() => history.length)).toBe(start + 1)
    // Every process narrowed by a type every incident of the Camunda 7 engine has: its read stops
    // again, and Show older reads the incidents raised before the oldest one read, naming the
    // entry anew.
    await page.getByRole("combobox", { name: "Process" }).selectOption("")
    await expect(page).toHaveURL(/\/app\/incidents$/)
    await page.getByRole("combobox", { name: "Incident type" }).selectOption("failedJob")
    await expect(page).toHaveURL(/\/app\/incidents\?type=failedJob$/)
    // Every engine read with the Camunda 7 type: the cluster holds none, and counts as read.
    await expect(page.getByText(/ on 2 of 4 engines, all versions; /)).toBeVisible({
      timeout: 30_000,
    })
    await expect(strip(page, `${C8_ENGINE} couldn't be read`)).toHaveCount(0)
    const older = page.getByRole("button", { name: "Show older incidents" }).first()
    await expect(older).toBeVisible({ timeout: 30_000 })
    const length = await page.evaluate(() => history.length)
    await older.click()
    await expect(page).toHaveURL(/&before=/)
    expect(await page.evaluate(() => history.length)).toBe(length)
  })
})

test.describe("the incident screen in German and dark on a phone", () => {
  for (const width of [390, 320]) {
    test(`fits ${width} px without scrolling sideways`, async ({ browser }) => {
      const context = await browser.newContext({
        locale: "de-DE",
        colorScheme: "dark",
        viewport: { width, height: 760 },
      })
      try {
        const page = await context.newPage()
        await signIn(page, "/app/incidents", { deployment: "incidents" })
        await expect(heading(page)).toHaveText("Incidents", { timeout: 15_000 })
        await expect(page.getByRole("table", { name: "Incidents nach Ursache" })).toBeVisible({
          timeout: 30_000,
        })
        await expect(strip(page, `${BROKEN_ENGINE} konnte nicht gelesen werden`)).toBeVisible()
        await rendered(page)
        expect(await scrollsSideways(page)).toBe(false)
        await expectNoAxeFinding(page)
      } finally {
        await context.close()
      }
    })
  }
})

test.describe("the incident screen with nothing open", () => {
  test("says no incident is open on the one engine it read", async ({ page }) => {
    await signIn(page, "/app/incidents", { deployment: "short" })
    await expect(heading(page)).toHaveText("Incidents", { timeout: 15_000 })
    await expect(page.getByText(`No open incidents on ${HEALTHY_ENGINE}.`)).toBeVisible({
      timeout: 15_000,
    })
    await rendered(page)
    await expectNoAxeFinding(page)
  })
})
