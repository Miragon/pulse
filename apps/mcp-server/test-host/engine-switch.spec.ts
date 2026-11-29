import { expect, test, type Page } from "@playwright/test"
import { BROKEN_ENGINE, HEALTHY_ENGINE } from "./engines.js"

/**
 * F109 (#696) in the BUILT bundle, behind the minimal SEP-1865 host (see test-host/README.md), in
 * Chromium, whose closed select changes its value on an arrow key: the cockpit's engine switch
 * switched on that key at once, and the switch, a navigation, pulled focus to the new view's
 * heading while the reader was still looking through the engines. An arrow only shows an engine;
 * Enter switches to it, and only then does the new view's heading, which names the engine, take
 * focus. The default deployment's two engines: the stub and the one that answers 503. A letter's
 * key down and its character can reach the page as two tasks, as the OS sends them; Chromium looks
 * the letter up on the character, so that change only shows an engine too.
 */

async function openJobs(page: Page) {
  const base = process.env.HOST_SIM_URL
  if (!base) throw new Error("HOST_SIM_URL is unset. Run via `playwright test -c test-host`")
  const args = { engine: HEALTHY_ENGINE, view: "jobs" }
  const query = new URLSearchParams({ tool: "engine_open_cockpit", args: JSON.stringify(args) })
  await page.goto(`${base}/?${query.toString()}`)
  const app = page.frameLocator("#app")
  const heading = app.getByRole("heading", { level: 1 })
  await expect(heading).toHaveText(`${HEALTHY_ENGINE} · Jobs`, { timeout: 15_000 })
  return { app, heading, select: app.getByRole("combobox", { name: "Selected engine" }) }
}

test("an arrow in the closed engine select only shows the other engine; Enter switches to it", async ({
  page,
}) => {
  const { heading, select } = await openJobs(page)
  const options = await select.evaluate((el: HTMLSelectElement) => ({
    names: Array.from(el.options, (option) => option.value),
    at: el.selectedIndex,
  }))
  expect(options.names).toHaveLength(2)
  const other = options.names[1 - options.at]
  await select.focus()
  // The native select's own key: Chromium changes a closed select's value on it.
  await page.keyboard.press(options.at === 0 ? "ArrowDown" : "ArrowUp")
  await expect(select).toHaveValue(other)
  await expect(select).toBeFocused()
  await expect(heading).toHaveText(`${HEALTHY_ENGINE} · Jobs`)

  await page.keyboard.press("Enter")
  await expect(heading).toHaveText(`${other} · Jobs`)
  await expect(heading).toBeFocused()
  await expect(select).toHaveValue(other)
})

test("Tab away from an engine an arrow showed: the select shows the open engine again", async ({
  page,
}) => {
  const { heading, select } = await openJobs(page)
  const at = await select.evaluate((el: HTMLSelectElement) => el.selectedIndex)
  await select.focus()
  await page.keyboard.press(at === 0 ? "ArrowDown" : "ArrowUp")
  await page.keyboard.press("Tab")
  await expect(select).toHaveValue(HEALTHY_ENGINE)
  await expect(heading).toHaveText(`${HEALTHY_ENGINE} · Jobs`)
})

test("a letter whose key down and character arrive apart only shows its engine; Enter switches", async ({
  page,
}) => {
  const { heading, select } = await openJobs(page)
  await select.focus()
  const cdp = await page.context().newCDPSession(page)
  const key = { key: "d", code: "KeyD", windowsVirtualKeyCode: 68, nativeVirtualKeyCode: 68 }
  // The OS's RawKeyDown, acknowledged, then its Char a moment later: two tasks in the renderer.
  await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key })
  await page.waitForTimeout(20)
  await cdp.send("Input.dispatchKeyEvent", { type: "char", text: "d", unmodifiedText: "d", ...key })
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...key })
  await expect(select).toHaveValue(BROKEN_ENGINE)
  await page.waitForTimeout(100)
  await expect(select).toBeFocused()
  await expect(heading).toHaveText(`${HEALTHY_ENGINE} · Jobs`)

  await page.keyboard.press("Enter")
  await expect(heading).toHaveText(`${BROKEN_ENGINE} · Jobs`)
  await expect(heading).toBeFocused()
})
