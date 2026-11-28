import { expect, test, type BrowserContext, type Page } from "@playwright/test"
import { CHAIN } from "../chain-engine.js"
import { CHAIN_ENGINE } from "../engines.js"
import { collectErrors, type Deployment, originOf, recordCalls, signIn } from "./web-sim.js"

/**
 * Copy link and the search's read on return (step 25 of #670), on the `chain` deployment (its
 * engine's processes, a process in one version, an instance on a tab) and the `search` one (what
 * was searched): each of the page's own screens copies its address with its state, the address
 * bar's, which a new tab opens in the same state; the search reads every engine again when the
 * reader comes back after more than 60 s, never before (the page's clock moved on).
 */

const ENGINE = `/app/engines/${CHAIN_ENGINE}`

const heading = (page: Page) => page.getByRole("heading", { level: 1 })

/** Copy link of the screen's bar, its toast, and what the clipboard holds then. */
async function copyLink(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Copy link" }).click()
  await expect(page.getByText("Copied the link")).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}

/** `url` in a new tab of the context, signed in already: the screen it shows. */
async function opened(context: BrowserContext, url: string): Promise<Page> {
  const tab = await context.newPage()
  await tab.goto(url)
  return tab
}

async function clipboardOf(context: BrowserContext, deployment: Deployment): Promise<void> {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: originOf(deployment),
  })
}

test.describe("Copy link on the page's own screens", () => {
  test("copies each screen's address with its state, which opens the same view again", async ({
    page,
    context,
  }) => {
    const errors = collectErrors(page)
    await clipboardOf(context, "chain")
    const origin = originOf("chain")

    await signIn(page, `${ENGINE}?q=order`, { deployment: "chain" })
    await expect(heading(page)).toHaveText(CHAIN_ENGINE, { timeout: 15_000 })
    expect(await copyLink(page)).toBe(`${origin}${ENGINE}?q=order`)
    const engine = await opened(context, `${origin}${ENGINE}?q=order`)
    await expect(
      engine.getByRole("searchbox", { name: "Search by name or BPMN process ID" }),
    ).toHaveValue("order", {
      timeout: 15_000,
    })
    await engine.close()

    const process = `${ENGINE}/processes/pulse-order?version=1&scope=all`
    await page.goto(`${origin}${process}`)
    await expect(heading(page)).toHaveText("Order fulfillment", { timeout: 15_000 })
    expect(await copyLink(page)).toBe(`${origin}${process}`)
    const version = await opened(context, `${origin}${process}`)
    await expect(version.getByRole("radio", { name: /^All/ })).toBeChecked({ timeout: 15_000 })
    await version.close()

    const instance = `${ENGINE}/instances/${CHAIN.dispatch}?tab=variables`
    await page.goto(`${origin}${instance}`)
    await expect(heading(page)).toHaveText("DSP-3001", { timeout: 15_000 })
    expect(await copyLink(page)).toBe(`${origin}${instance}`)
    const tab = await opened(context, `${origin}${instance}`)
    await expect(tab.getByRole("tab", { name: /^Variables/ })).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 15_000 },
    )
    await tab.close()
    expect(errors).toEqual([])
  })

  test("the search copies what it searched, and reads again on a return after 60 s, never before", async ({
    page,
    context,
  }) => {
    await clipboardOf(context, "search")
    await page.clock.install()
    const calls = recordCalls(page)
    const finds = () => calls.filter((call) => call.name === "engine_screen_find_data").length
    await signIn(page, "/app/search?q=ORD-7003", { deployment: "search" })
    await expect(heading(page)).toHaveText("ORD-7003", { timeout: 15_000 })
    await expect(page.getByRole("table", { name: "Found instances" })).toBeVisible({
      timeout: 15_000,
    })
    expect(await copyLink(page)).toBe(`${originOf("search")}/app/search?q=ORD-7003`)
    await expect.poll(finds).toBe(2)

    const back = () => page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await page.clock.fastForward(30_000)
    await back()
    await page.waitForTimeout(500)
    expect(finds()).toBe(2)

    await page.clock.fastForward(31_000)
    await back()
    await expect.poll(finds).toBe(4)
    await expect(page.getByRole("table", { name: "Found instances" })).toBeVisible()
  })
})
