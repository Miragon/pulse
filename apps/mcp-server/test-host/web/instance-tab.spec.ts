import { expect, test, type Page } from "@playwright/test"
import { CHAIN_ENGINE } from "../engines.js"
import { expectNoAxeFinding, navEntry, originOf, rendered, signIn } from "./web-sim.js"

/**
 * The tab the instance screen opens on where its address names none (#696 F10), on `chain`:
 * DSP-3001 holds a root incident in the instance it called, so its first visit opens Incidents.
 * Once its incident is resolved (the page's route answers the instance without incidents from then
 * on), neither the Refresh, a reload, Back nor Forward switches the tab by itself; a first visit in
 * a new entry opens where the instance waits now. In German, dark and at 320 px a reload keeps it,
 * and axe finds nothing.
 */

const DISPATCH = "0488e88f-ea3a-11f1-bff2-824fc9c3c53e"
const INSTANCE = `/app/engines/${CHAIN_ENGINE}/instances/${DISPATCH}`
const INSTANCE_FEED = "engine_screen_instance_data"

/** From now on the engine answers the instance as one whose incident is resolved: it holds none. */
async function resolveIncidents(page: Page): Promise<void> {
  await page.route("**/app/api/call", async (route) => {
    const call = route.request().postDataJSON() as { name: string }
    if (call.name !== INSTANCE_FEED) {
      await route.continue()
      return
    }
    const response = await route.fetch()
    // A feed's answer: its JSON as the result's text (an app-only feed has no structured half).
    const body = (await response.json()) as { result: { content: { text: string }[] } }
    const [first] = body.result.content
    if (first) first.text = JSON.stringify({ ...JSON.parse(first.text), incidents: [] })
    await route.fulfill({ response, json: body })
  })
}

const selected = (page: Page) => page.getByRole("tab", { selected: true })
/** The Incidents tab once a read answered without the instance's incident. */
const resolved = (page: Page, name = "Incidents") =>
  expect(page.getByRole("tab", { name: new RegExp(`^${name} 0$`) })).toBeVisible({
    timeout: 15_000,
  })

test.describe("the tab the instance screen opens on", () => {
  test("stays through a Refresh, a reload, Back and Forward once the instance's state changed", async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await signIn(page, INSTANCE, { deployment: "chain" })
    await expect(selected(page)).toHaveText(/^Incidents/, { timeout: 15_000 })
    await resolveIncidents(page)

    await page.getByRole("button", { name: "Refresh" }).click()
    await resolved(page)
    await expect(selected(page)).toHaveText(/^Incidents/)

    await page.reload()
    await resolved(page)
    await expect(selected(page)).toHaveText(/^Incidents/)

    await navEntry(page, "Processes").click()
    await expect(page.getByRole("heading", { level: 1, name: CHAIN_ENGINE })).toBeVisible({
      timeout: 15_000,
    })
    await page.goBack()
    await resolved(page)
    await expect(selected(page)).toHaveText(/^Incidents/)
    await page.goForward()
    await page.goBack()
    await resolved(page)
    await expect(selected(page)).toHaveText(/^Incidents/)
    expect(new URL(page.url()).search).toBe("")

    // A first visit in a new entry opens by the instance's state now: where it waits. (A load of
    // the same address would be the browser's reload of the entry, which keeps its state.)
    await page.goto(`${originOf("chain")}/app/engines/${CHAIN_ENGINE}`)
    await page.goto(`${originOf("chain")}${INSTANCE}`)
    await resolved(page)
    await expect(selected(page)).toHaveText(/^Waiting/)
  })
})

test.describe("the tab the instance screen opens on, in German, dark and at 320 px", () => {
  test.use({ locale: "de-DE", colorScheme: "dark", viewport: { width: 320, height: 800 } })

  test("stays through a reload once the instance's state changed, and axe finds nothing", async ({
    page,
  }) => {
    await signIn(page, INSTANCE, { deployment: "chain" })
    await expect(selected(page)).toHaveText(/^Incidents/, { timeout: 15_000 })
    await resolveIncidents(page)

    await page.reload()
    await resolved(page)
    await expect(selected(page)).toHaveText(/^Incidents/)
    await rendered(page)
    await expectNoAxeFinding(page)
  })
})
