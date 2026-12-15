import { expect, test, type Page } from "@playwright/test"
import { C8_PAST_CAP_ENGINE, HEALTHY_ENGINE } from "../engines.js"
import {
  collectErrors,
  engineReadsOf,
  expectNoAxeFinding,
  recordCalls,
  rendered,
  signIn,
} from "./web-sim.js"

/**
 * A Camunda 8 cluster past its cap of 10,000 processes with running instances on the web app's
 * page (owner decision B of #941), on the `pastCap` deployment (the stub beside the cluster of
 * c8-past-the-cap.ts): its engine screen's figures fail there, and the page says so as before, its
 * row "not read" and its strip on the start page, the screen's failure with Try again; once they
 * failed, the start page's row and the engine screen's bar show the server's verdict all the same
 * (`engine_screen_verdict_data`, Degraded over the cluster's three open incidents), read after the
 * figures, never beside them. The stub's row keeps its figures and its verdict. No console error,
 * axe finds nothing, and in German and dark at 320 px neither page scrolls sideways.
 */

const FEED = "engine_screen_processes_data"
const VERDICT_FEED = "engine_screen_verdict_data"
const ENGINE = `/app/engines/${C8_PAST_CAP_ENGINE}`

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const engineRow = (page: Page, engine: string, table = "Engines") =>
  page.getByRole("table", { name: table }).getByRole("row", { name: `Engine ${engine}` })
/** The state a row of the engine table shows: the verdict's word, or why it shows none. */
const stateOf = (page: Page, engine: string, table?: string) =>
  engineRow(page, engine, table).locator("td").nth(1)
/** The verdict in the engine screen's bar. */
const barVerdict = (page: Page) => page.locator("[data-slot=view-bar] [data-part=engine-verdict]")

/** Whether the page scrolls sideways: no view may widen it (WCAG 1.4.10). */
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

/** The reads of the cluster's figures and verdict, in the order the page sent them. */
const clusterReads = (calls: ReturnType<typeof recordCalls>) =>
  calls
    .filter((call) => call.arguments?.engine === C8_PAST_CAP_ENGINE)
    .map((call) => call.name)
    .filter((name) => name === FEED || name === VERDICT_FEED)

test.describe("a Camunda 8 cluster past its cap of 10,000 processes", () => {
  test("the start page shows its verdict beside the failure of its figures", async ({ page }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, "/app", { deployment: "pastCap" })
    await expect(heading(page)).toHaveText("All engines", { timeout: 15_000 })
    await expect(page.getByText(`${C8_PAST_CAP_ENGINE} couldn't be read`)).toBeVisible({
      timeout: 30_000,
    })
    await expect(stateOf(page, C8_PAST_CAP_ENGINE)).toHaveText("Degraded", { timeout: 30_000 })
    await expect(stateOf(page, HEALTHY_ENGINE)).toHaveText("Stable")
    // Its figures not read, its process count among them.
    await expect(engineRow(page, C8_PAST_CAP_ENGINE).locator("td").nth(2)).toHaveText(/not read/)
    // The verdict read once its figures failed, after their retries, never beside them.
    const reads = clusterReads(calls)
    expect(reads.at(-1)).toBe(VERDICT_FEED)
    expect(reads.filter((name) => name === VERDICT_FEED)).toHaveLength(1)
    expect(reads.slice(0, -1).every((name) => name === FEED)).toBe(true)
    expect(engineReadsOf(calls, VERDICT_FEED)).toContain(HEALTHY_ENGINE)
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
  })

  test("its engine screen shows the verdict in its bar over the failure it says", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, ENGINE, { deployment: "pastCap" })
    await expect(heading(page)).toHaveText(C8_PAST_CAP_ENGINE, { timeout: 15_000 })
    const failure = page.getByRole("alert")
    await expect(
      failure.getByText(`The processes of ${C8_PAST_CAP_ENGINE} couldn't be loaded`),
    ).toBeVisible({ timeout: 30_000 })
    await expect(failure.getByRole("button", { name: "Try again" })).toBeVisible()
    await expect(barVerdict(page)).toHaveText("Degraded", { timeout: 30_000 })
    // The server's words under Details: the cluster's cap.
    await failure.getByText("Details").click()
    await expect(
      failure.getByText(/more than 10,000 processes with running instances/),
    ).toBeVisible()
    const reads = clusterReads(calls)
    expect(reads.at(-1)).toBe(VERDICT_FEED)
    expect(reads.filter((name) => name === VERDICT_FEED)).toHaveLength(1)
    expect(calls.map((call) => call.name)).not.toContain("engine_open_cockpit")
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
  })

  test("in German and dark at 320 px, both pages without scrolling sideways", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      locale: "de-DE",
      colorScheme: "dark",
      viewport: { width: 320, height: 760 },
    })
    try {
      const page = await context.newPage()
      await signIn(page, "/app", { deployment: "pastCap" })
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
      await expect(page.getByText(`${C8_PAST_CAP_ENGINE} konnte nicht gelesen werden`)).toBeVisible(
        { timeout: 30_000 },
      )
      await expect(stateOf(page, C8_PAST_CAP_ENGINE)).toHaveText("Beeinträchtigt", {
        timeout: 30_000,
      })
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)

      await engineRow(page, C8_PAST_CAP_ENGINE).click()
      await expect(heading(page)).toHaveText(C8_PAST_CAP_ENGINE, { timeout: 15_000 })
      await expect(
        page
          .getByRole("alert")
          .getByText(`Die Prozesse von ${C8_PAST_CAP_ENGINE} konnten nicht geladen werden`),
      ).toBeVisible({ timeout: 30_000 })
      await expect(barVerdict(page)).toHaveText("Beeinträchtigt", { timeout: 30_000 })
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)
    } finally {
      await context.close()
    }
  })
})
