import { expect, test, type Page } from "@playwright/test"
import { CHAIN_ENGINE } from "../engines.js"
import { recordCalls, rendered, sectionEntry, signIn } from "./web-sim.js"

/**
 * The cockpit's trail ahead of the page's own screens (#696 F141) on `trail`: a board over the
 * chain engine, whose count with incident opens the engine's incidents, since #671 S7b the page's
 * incident screen narrowed to the engine, which claims the cockpit's place, so no cockpit starts
 * there. Back to the board starts the cockpit there with the memo its entry kept, and the page reads
 * that view once; Forward shows the screen again without a view.
 */

const BOARD = "/app/boards/shipping"

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const viewCalls = (calls: readonly { name: string }[]) =>
  calls.filter(({ name }) => name === "engine_open_cockpit").length

test("a board's count with incident opens the incident screen, and Back starts the board anew from its entry", async ({
  page,
}) => {
  test.setTimeout(60_000)
  const calls = recordCalls(page)
  await signIn(page, BOARD, { deployment: "trail" })
  await expect(heading(page)).toHaveText("Shipping desk", { timeout: 15_000 })
  const count = page.getByRole("main").getByRole("button", { name: /^shop\s+3\s+with incident$/ })
  await expect(count).toBeVisible()
  const atBoard = viewCalls(calls)

  await count.click()
  await expect(heading(page)).toHaveText(`${CHAIN_ENGINE} · Incidents`, { timeout: 15_000 })
  await expect(page).toHaveURL(new RegExp(`/app/engines/${CHAIN_ENGINE}/incidents$`))
  await expect(heading(page)).toBeFocused()
  await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
  await rendered(page)
  // The page took the cockpit's place over: no view started for it.
  expect(viewCalls(calls)).toBe(atBoard)

  await page.goBack()
  await expect(heading(page)).toHaveText("Shipping desk", { timeout: 15_000 })
  await expect(page).toHaveURL(new RegExp(`${BOARD}$`))
  await expect(count).toBeVisible({ timeout: 15_000 })
  await rendered(page)
  await page.waitForLoadState("networkidle")
  expect(viewCalls(calls)).toBe(atBoard + 1)

  await page.goForward()
  await expect(heading(page)).toHaveText(`${CHAIN_ENGINE} · Incidents`, { timeout: 15_000 })
  expect(viewCalls(calls)).toBe(atBoard + 1)
})
