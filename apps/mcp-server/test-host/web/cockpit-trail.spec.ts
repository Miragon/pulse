import { expect, test, type Page } from "@playwright/test"
import { CHAIN } from "../chain-engine.js"
import { CHAIN_ENGINE } from "../engines.js"
import { recordCalls, rendered, signIn } from "./web-sim.js"

/**
 * The cockpit's trail ahead of the page's own screens (#696 F141) on `trail`: a board over the
 * chain engine, whose count with incident opens the cockpit's incidents with the board in its
 * crumbs, a process there that opens the page's process screen, and an instance of it its instance
 * screen. Back to the incidents starts the cockpit there with the memo its entry kept: its crumbs
 * name the board and lead back to it, and the page reads that view once.
 */

const BOARD = "/app/boards/shipping"

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const crumbs = (page: Page) => page.getByRole("navigation", { name: "Breadcrumb" })

test("Back from the page's screens to the cockpit keeps its crumbs and the way to the board", async ({
  page,
}) => {
  test.setTimeout(60_000)
  const calls = recordCalls(page)
  await signIn(page, BOARD, { deployment: "trail" })
  await expect(heading(page)).toHaveText("Shipping desk", { timeout: 15_000 })

  await page
    .getByRole("main")
    .getByRole("button", { name: /^shop\s+3\s+with incident$/ })
    .click()
  await expect(heading(page)).toHaveText(`${CHAIN_ENGINE} · Incidents`, { timeout: 15_000 })
  await expect(crumbs(page).getByRole("button", { name: "Shipping desk" })).toBeVisible()
  await page.getByRole("button", { name: "Open Print label" }).click()
  await expect(heading(page)).toHaveText("Print label", { timeout: 15_000 })
  await page.getByRole("table", { name: "Instances" }).locator("tbody > tr").first().click()
  await expect(page).toHaveURL(new RegExp(`/instances/${CHAIN.label}`), { timeout: 15_000 })
  await rendered(page)

  await page.goBack()
  await expect(heading(page)).toHaveText("Print label", { timeout: 15_000 })
  const before = calls.length
  await page.goBack()
  await expect(heading(page)).toHaveText(`${CHAIN_ENGINE} · Incidents`, { timeout: 15_000 })
  await expect(crumbs(page).getByRole("button", { name: "Shipping desk" })).toBeVisible()
  await expect(crumbs(page)).toContainText("Incidents")
  await expect(page.getByRole("button", { name: "Open Print label" })).toBeVisible()
  await rendered(page)
  await page.waitForLoadState("networkidle")
  expect(calls.slice(before).map(({ name }) => name)).toEqual(["engine_open_cockpit"])

  await crumbs(page).getByRole("button", { name: "Shipping desk" }).click()
  await expect(heading(page)).toHaveText("Shipping desk", { timeout: 15_000 })
  await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
})
