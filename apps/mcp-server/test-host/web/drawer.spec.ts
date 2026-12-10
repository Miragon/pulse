import { expect, test, type Page } from "@playwright/test"
import { HEALTHY_ENGINE } from "../engines.js"
import { expectNoAxeFinding, navigation, rendered, signIn } from "./web-sim.js"

/**
 * The page's drawer under 64rem (#696 F142) on the real server: Back with the drawer open closes
 * it, the focus on the heading of the entry Back leads to; a window grown to 64rem closes it and
 * hands the focus to the navigation's entry of the place beside the view; where the menu that
 * opened it shows no more (the view's bar replaced the page's own row), closing hands the focus to
 * the menu that shows. Never the body. At 600 px in English and light, at 320 px in German and
 * dark; axe finds nothing.
 */

const JOBS = `/app/engines/${HEALTHY_ENGINE}/jobs`

/** What holds the focus: the body, or an element by its role-ish tag and its name. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement
    if (active === null || active === document.body) return "body"
    const name = active.getAttribute("aria-label") ?? active.textContent ?? ""
    return `${active.tagName.toLowerCase()} ${name.trim()}`
  })

const CASES = [
  { locale: "en-US", colorScheme: "light", width: 600, menu: "Menu" },
  { locale: "de-DE", colorScheme: "dark", width: 320, menu: "Menü" },
] as const

for (const { locale, colorScheme, width, menu } of CASES) {
  test.describe(`the page's drawer at ${String(width)} px (${locale}, ${colorScheme})`, () => {
    test.use({ locale, colorScheme, viewport: { width, height: 700 } })

    const drawer = (page: Page) => page.getByRole("dialog", { name: "Pulse" })
    const heading = (page: Page) => page.getByRole("heading", { level: 1 })
    const barMenu = (page: Page) =>
      page
        .locator("[data-slot=view-bar]")
        .filter({ has: heading(page) })
        .getByRole("button", { name: menu, exact: true })

    test("closes on Back, the focus on the heading of the entry Back leads to", async ({
      page,
    }) => {
      await signIn(page, JOBS)
      await expect(heading(page)).toBeVisible({ timeout: 15_000 })
      const jobs = await heading(page).textContent()
      await barMenu(page).click()
      await drawer(page)
        .getByRole("group", { name: "Engines" })
        .getByRole("link", { name: "Incidents", exact: true })
        .click()
      await expect(drawer(page)).toBeHidden()
      await expect(heading(page)).not.toHaveText(jobs ?? "", { timeout: 15_000 })

      await barMenu(page).click()
      await expect(drawer(page)).toBeVisible()
      await page.goBack()

      await expect(drawer(page)).toBeHidden()
      await expect(heading(page)).toHaveText(jobs ?? "", { timeout: 15_000 })
      await expect(heading(page)).toBeFocused()
      await rendered(page)
      await expectNoAxeFinding(page)
    })

    test("closes as the window grows to 64rem, the focus on the navigation's entry beside the view", async ({
      page,
    }) => {
      await signIn(page, JOBS)
      await expect(heading(page)).toBeVisible({ timeout: 15_000 })
      await barMenu(page).click()
      await expect(drawer(page)).toBeVisible()

      await page.setViewportSize({ width: 1280, height: 780 })

      await expect(drawer(page)).toBeHidden()
      const entry = navigation(page).getByRole("link", { name: "Jobs", exact: true })
      await expect(entry).toHaveAttribute("aria-current", "page")
      await expect(entry).toBeFocused()
      await rendered(page)
      await expectNoAxeFinding(page)
    })

    test("hands the focus to the menu that shows where the one that opened it shows no more", async ({
      page,
    }) => {
      // The view tool's answer waits: the page's own row holds the menu meanwhile.
      let answer: () => void = () => undefined
      const answered = new Promise<void>((resolve) => {
        answer = resolve
      })
      await page.route("**/app/api/call", async (route) => {
        const call = route.request().postDataJSON() as { name: string }
        if (call.name === "engine_open_cockpit") await answered
        await route.continue()
      })
      await signIn(page, JOBS)
      const row = page.locator("[data-slot=page-menu-row]").getByRole("button", { name: menu })
      await expect(row).toBeVisible({ timeout: 15_000 })
      await row.click()
      await expect(drawer(page)).toBeVisible()

      answer()
      // The view's bar shows behind the drawer, which hides the page's row with its menu.
      await expect(row).toBeHidden({ timeout: 15_000 })
      await page.keyboard.press("Escape")

      await expect(drawer(page)).toBeHidden()
      await expect(barMenu(page)).toBeFocused()
      expect(await focused(page)).not.toBe("body")
      await page.unroute("**/app/api/call")
    })
  })
}
