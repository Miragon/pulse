import { expect, test, type Page } from "@playwright/test"
import { CHAIN_ENGINE } from "../engines.js"
import { expectNoAxeFinding, recordCalls, rendered, signIn, type PageCall } from "./web-sim.js"

/**
 * #838 (from #696) on the built web app, in Chromium, whose closed select changes its value on an
 * arrow key: the process screen's version picker opened each version it passed, a read of the
 * screen and a new entry of the page's history per key. An arrow only shows a version; Enter, or
 * leaving the picker, opens it. In German and dark at 320 px its description says so, and axe
 * finds nothing.
 */

const ORDER = `/app/engines/${CHAIN_ENGINE}/processes/pulse-order`
const SCREEN_FEED = "engine_screen_process_data"

const picker = (page: Page) => page.getByRole("combobox", { name: "Version", exact: true })

/** The versions the page asked the screen for, in order. */
const versionReads = (calls: readonly PageCall[]) =>
  calls.filter((call) => call.name === SCREEN_FEED).map((call) => call.arguments?.version ?? null)

const entries = (page: Page) => page.evaluate(() => history.length)

async function openOrder(page: Page) {
  const calls = recordCalls(page)
  await signIn(page, ORDER, { deployment: "chain" })
  await expect(picker(page)).toHaveValue(/^pulse-order:2:/, { timeout: 15_000 })
  await rendered(page)
  return { calls, start: await entries(page), reads: versionReads(calls).length }
}

test.describe("the process screen's version picker takes a key as a look, not a pick", () => {
  test("an arrow reads nothing and writes no entry; Enter opens the version shown", async ({
    page,
  }) => {
    const { calls, start, reads } = await openOrder(page)
    await picker(page).focus()
    await page.keyboard.press("ArrowDown")
    await rendered(page)

    await expect(picker(page)).toHaveValue(/^pulse-order:1:/)
    await expect(page).toHaveURL(new RegExp(`${ORDER}$`))
    expect(await entries(page)).toBe(start)
    expect(versionReads(calls).slice(reads)).toEqual([])

    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`${ORDER}\\?version=1$`))
    expect(await entries(page)).toBe(start + 1)
    await expect.poll(() => versionReads(calls).slice(reads)).toContain(1)
    await expect(picker(page)).toBeFocused()
  })

  test("leaving the picker opens the version an arrow showed", async ({ page }) => {
    const { calls, reads } = await openOrder(page)
    await picker(page).focus()
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Tab")
    await expect(page).toHaveURL(new RegExp(`${ORDER}\\?version=1$`))
    await expect.poll(() => versionReads(calls).slice(reads)).toContain(1)
  })
})

test.describe("the version picker in German and dark at 320 px", () => {
  test.use({ locale: "de-DE", colorScheme: "dark", viewport: { width: 320, height: 800 } })

  test("says how it picks, keeps a key a look, and axe finds nothing", async ({ page }) => {
    const { start } = await openOrder(page)
    await expect(picker(page)).toHaveAccessibleDescription(
      "Wähl eine Version und drück Enter, um sie zu zeigen.",
    )
    await picker(page).focus()
    await page.keyboard.press("ArrowDown")
    await rendered(page)
    expect(await entries(page)).toBe(start)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await expectNoAxeFinding(page)
  })
})
