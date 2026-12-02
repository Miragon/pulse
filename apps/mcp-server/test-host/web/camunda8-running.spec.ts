import { expect, test, type Page } from "@playwright/test"
import { FAILED_ORDER_KEY } from "../c8-engine.js"
import { C8_ENGINE } from "../engines.js"
import { collectErrors, expectNoAxeFinding, recordCalls, rendered, signIn } from "./web-sim.js"

/**
 * A Camunda 8 engine's running instances on the web app's page (#767, slice C3), on the
 * `camunda8` deployment over test:host's loopback cluster (c8-engine.ts): the engine's list of
 * running instances at its address is the cockpit's instance list over the cluster, never the
 * gate, its first page the cockpit's start of the list and no screen feed read: its three running orders, each naming its
 * process, Suspended unknown ("—"), the search of a whole business key; a row opens the page's
 * instance screen. A process's instances are its process screen (camunda8-screens.spec.ts).
 * No console error, axe.
 */

const INSTANCES = `/app/engines/${C8_ENGINE}/instances`

const heading = (page: Page) => page.getByRole("heading", { level: 1 })

test.describe("a Camunda 8 engine's running instances on the web app's page", () => {
  test("its list is the cockpit's over the cluster, a row its instance screen", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, INSTANCES, { deployment: "camunda8" })
    const region = page.getByRole("region", { name: "Running instances", exact: true })
    await expect(region.getByRole("row", { name: /^Instance / })).toHaveCount(3, {
      timeout: 15_000,
    })
    // The cockpit's list over the cluster (#767 C3), never its gate.
    await expect(page.locator("[data-slot=boards-only-engine]")).toHaveCount(0)
    await expect(region.getByText("Order fulfillment").first()).toBeVisible()
    await expect(page.getByRole("radio", { name: /^Suspended/ })).toContainText("—")
    await expect(page.getByPlaceholder("Search by whole business key…")).toBeVisible()
    // The cockpit's start of the list, which reads its feed's first page, and no screen feed.
    expect(calls.map(({ name, arguments: args }) => [name, args?.view])).toContainEqual([
      "engine_open_cockpit",
      "process-instances",
    ])
    expect(calls.filter(({ name }) => name.startsWith("engine_screen_"))).toEqual([])
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
    await region.getByRole("row", { name: "Instance ORD-7001" }).click()
    await expect(heading(page)).toHaveText(/ORD-7001/, { timeout: 15_000 })
    expect(new URL(page.url()).pathname).toBe(
      `/app/engines/${C8_ENGINE}/instances/${FAILED_ORDER_KEY}`,
    )
  })
})
