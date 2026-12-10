import { expect, test, type Page } from "@playwright/test"
import { BUSY_ENGINE, C8_ENGINE, CHAIN_ENGINE } from "../engines.js"
import {
  collectErrors,
  expectNoAxeFinding,
  navEntry,
  recordCalls,
  rendered,
  sectionEntry,
  signIn,
} from "./web-sim.js"

/**
 * The ways into the incident screen (#671 S8, the design's 2.2). On the `incidents` deployment
 * (incidents.spec.ts names its engines) the start page's bar offers Incidents, which opens the
 * screen over every engine in a new entry, its heading focused and the entry under Start current;
 * a process with an open root incident offers Incidents of this process, which opens the screen
 * narrowed to its engine and process in a new entry, the engine's section current, on Camunda 7
 * (`busy`'s process-01, thousands of open root incidents) and on Camunda 8 (the cluster's Order
 * fulfillment, one), Back leading to the process again; there the version shown outlines its own,
 * so the bar reads no count of the engine screen. On `chain` (the kit world's run, the process
 * screen's deployment) Order fulfillment, whose open incident stands in its version 1, offers the
 * way at its version 2 by the engine screen's count, and Dispatch order, whose instance waits for
 * an incident in the instance it called, none. In German, dark, at 320 px both bars fit without scrolling sideways,
 * and axe finds nothing. An incident's All with this cause in its process: instance-screen.spec.ts
 * (Camunda 7) and camunda8-screens.spec.ts (Camunda 8).
 */

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const bar = (page: Page) => page.locator("[data-slot=view-bar]")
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

test.describe("the ways into the incident screen", () => {
  test("the start page's Incidents opens every engine's in a new entry", async ({ page }) => {
    const errors = collectErrors(page)
    await signIn(page, "/app", { deployment: "incidents" })
    await expect(heading(page)).toHaveText("All engines", { timeout: 15_000 })
    const start = await entries(page)
    await bar(page).getByRole("link", { name: "Incidents", exact: true }).click()
    await expect(heading(page)).toHaveText("Incidents", { timeout: 15_000 })
    expect(here(page)).toBe("/app/incidents")
    expect(await entries(page)).toBe(start + 1)
    await expect(heading(page)).toBeFocused()
    await expect(navEntry(page, "Incidents").first()).toHaveAttribute("aria-current", "page")
    await expect(causes(page)).toBeVisible({ timeout: 30_000 })
    await page.goBack()
    await expect(heading(page)).toHaveText("All engines", { timeout: 15_000 })
    expect(errors.filter((error) => !/503|Failed to load resource/.test(error))).toEqual([])
  })

  for (const [engine, key] of [
    [BUSY_ENGINE, "process-01"],
    [C8_ENGINE, "pulse-order"],
  ] as const) {
    test(`a process's Incidents of this process opens its incidents on ${engine}`, async ({
      page,
    }) => {
      const errors = collectErrors(page)
      const calls = recordCalls(page)
      const process = `/app/engines/${engine}/processes/${key}`
      await signIn(page, process, { deployment: "incidents" })
      const way = bar(page).getByRole("link", { name: "Incidents of this process" })
      await expect(way).toBeVisible({ timeout: 30_000 })
      await rendered(page)
      // The version shown outlines its own open root incident: the engine screen's count stays unread.
      expect(calls.filter((call) => call.name === "engine_screen_processes_data")).toEqual([])
      const start = await entries(page)
      await way.click()
      await expect(heading(page)).toHaveText(`${engine} · Incidents`, { timeout: 15_000 })
      expect(here(page)).toBe(`/app/engines/${engine}/incidents?process=${key}`)
      expect(await entries(page)).toBe(start + 1)
      await expect(heading(page)).toBeFocused()
      await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
      await expect(page.getByRole("combobox", { name: "Process" })).toHaveValue(
        JSON.stringify([key, null]),
        { timeout: 30_000 },
      )
      await expect(causes(page).getByRole("row").nth(1)).toBeVisible({ timeout: 30_000 })
      await rendered(page)
      await expectNoAxeFinding(page)
      await page.goBack()
      expect(here(page)).toBe(process)
      await expect(way).toBeVisible({ timeout: 15_000 })
      expect(errors.filter((error) => !/503|Failed to load resource/.test(error))).toEqual([])
    })
  }

  test("a process offers the way where a version holds an open incident, never where none does", async ({
    page,
  }) => {
    const way = bar(page).getByRole("link", { name: "Incidents of this process" })
    const counts = recordCalls(page)
    await signIn(page, `/app/engines/${CHAIN_ENGINE}/processes/pulse-order`, {
      deployment: "chain",
    })
    await expect(heading(page)).toHaveText("Order fulfillment", { timeout: 15_000 })
    await expect(way).toHaveAttribute(
      "href",
      `/app/engines/${CHAIN_ENGINE}/incidents?process=pulse-order`,
      { timeout: 15_000 },
    )
    // Its version 2 holds no incident: the engine screen's count of version 1's offers the way.
    expect(counts.some((call) => call.name === "engine_screen_processes_data")).toBe(true)
    const calls = recordCalls(page)
    await page.goto(
      new URL(`/app/engines/${CHAIN_ENGINE}/processes/pulse-dispatch`, page.url()).href,
    )
    await expect(heading(page)).toHaveText("Dispatch order", { timeout: 15_000 })
    // Its instance waits for a called instance's incident: the engine screen counts none of its own.
    await expect
      .poll(() => calls.some((call) => call.name === "engine_screen_processes_data"))
      .toBe(true)
    await rendered(page)
    await expect(way).toHaveCount(0)
    await expect(bar(page).locator("[data-part=incidents-link]")).toHaveCount(0)
  })
})

test.describe("the ways into the incident screen in German and dark on a phone", () => {
  test("fit 320 px without scrolling sideways", async ({ browser }) => {
    const context = await browser.newContext({
      locale: "de-DE",
      colorScheme: "dark",
      viewport: { width: 320, height: 760 },
    })
    try {
      const page = await context.newPage()
      await signIn(page, "/app", { deployment: "incidents" })
      await expect(heading(page)).toHaveText("Alle Engines", { timeout: 15_000 })
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
      await expect(bar(page).getByRole("link", { name: "Incidents", exact: true })).toBeVisible()
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)

      await page.goto(new URL(`/app/engines/${BUSY_ENGINE}/processes/process-01`, page.url()).href)
      const way = bar(page).getByRole("link", { name: "Incidents dieses Prozesses" })
      await expect(way).toBeVisible({ timeout: 30_000 })
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)
    } finally {
      await context.close()
    }
  })
})
