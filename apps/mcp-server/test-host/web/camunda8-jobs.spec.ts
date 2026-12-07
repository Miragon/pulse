import { expect, test, type Page } from "@playwright/test"
import { FAILED_ORDER_KEY } from "../c8-engine.js"
import { C8_ENGINE } from "../engines.js"
import {
  collectErrors,
  expectNoAxeFinding,
  navEntry,
  recordCalls,
  rendered,
  signIn,
} from "./web-sim.js"

/**
 * The jobs page of a Camunda 8 engine (slice J4 of #841), on the `camunda8` deployment over
 * test:host's loopback cluster (c8-engine.ts, its world c8-world.ts): the navigation offers it
 * beside the engine's processes and incidents, and the page shows the cockpit's jobs over the
 * cluster, its three running orders' jobs at "Charge payment", the one failed for good (ORD-7001's)
 * first, each segment counted from the cluster's answer; `?failed=true` lists those without
 * retries alone. Nothing writes and no hand-off shows. A row opens its instance on the page's
 * instance screen. In German and dark at 320 px no screen widens the page (WCAG 1.4.10); axe finds
 * nothing. Since no route of the cockpit refuses a cluster any more, the page's one state of a view
 * that does not read its engine is planted on the page's call, the server's refusal as it words it:
 * the page's words, the server's under Details, no Try again, a link to the start page.
 */

const JOBS = `/app/engines/${C8_ENGINE}/jobs`

/** The server's refusal of a view whose route does not read the engine, as it words it. */
const NOT_SERVED =
  `[ENGINE_DIALECT_NOT_SERVED] Engine "${C8_ENGINE}" is a Camunda 8 engine, and this tool or ` +
  "view reads the Camunda 7 REST API (Camunda 7, CIB seven, Operaton), so nothing was sent."

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const jobRows = (page: Page) =>
  page
    .getByRole("region", { name: "Jobs", exact: true })
    .getByRole("row", { name: /^Job at Charge payment, instance / })

/** Whether the page scrolls sideways: no screen may widen it (WCAG 1.4.10). */
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

test.describe("the jobs page of a Camunda 8 engine", () => {
  test("its open jobs, the one without retries first, each segment counted, no write", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, JOBS, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText(`${C8_ENGINE} · Jobs`, { timeout: 15_000 })
    await expect(navEntry(page, "Jobs")).toHaveAttribute("aria-current", "page")
    await expect(jobRows(page)).toHaveCount(3)
    await expect(jobRows(page).first()).toContainText("the card gateway is unreachable")
    const scopes = page.getByRole("radiogroup", { name: "Show jobs" })
    await expect(scopes.getByRole("radio", { name: /^All/ })).toContainText("3")
    await expect(scopes.getByRole("radio", { name: /^Without retries/ })).toContainText("1")
    // A cluster is read-only: no retry, no column for one.
    await expect(page.getByRole("button", { name: /^Retry job/ })).toHaveCount(0)
    await expect(page.getByRole("columnheader", { name: "Actions" })).toHaveCount(0)
    expect(calls.filter((call) => call.name === "engine_open_cockpit")).toEqual([
      expect.objectContaining({ arguments: { view: "jobs", engine: C8_ENGINE } }),
    ])
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
  })

  test("?failed=true lists those without retries alone, a row opening its instance", async ({
    page,
  }) => {
    await signIn(page, `${JOBS}?failed=true`, { deployment: "camunda8" })
    await expect(jobRows(page)).toHaveCount(1, { timeout: 15_000 })
    await expect(page.getByText("1 without retries")).toBeVisible()
    await jobRows(page).first().click()
    await expect(heading(page)).toHaveText(/ORD-7001/, { timeout: 15_000 })
    expect(new URL(page.url()).pathname).toBe(
      `/app/engines/${C8_ENGINE}/instances/${FAILED_ORDER_KEY}`,
    )
  })

  test("a view the server says doesn't read the engine: the page's one state, the way to the start page", async ({
    page,
  }) => {
    const calls = recordCalls(page)
    await page.route("**/app/api/call", async (route) => {
      const call = route.request().postDataJSON() as { name: string }
      if (call.name !== "engine_open_cockpit") return route.continue()
      const result = { isError: true, content: [{ type: "text", text: NOT_SERVED }] }
      return route.fulfill({ json: { result } })
    })
    await signIn(page, JOBS, { deployment: "camunda8" })
    const alert = page.getByRole("alert")
    const refused = "This view doesn't read this engine"
    await expect(alert.getByRole("heading", { level: 1, name: refused })).toBeVisible({
      timeout: 15_000,
    })
    await expect(
      alert.getByText(
        "Pulse shows its processes and instances on pages of their own. Open the engine from Pulse's start page.",
      ),
    ).toBeVisible()
    await expect(alert.getByText(NOT_SERVED)).toBeAttached()
    await expect(alert.getByRole("button", { name: "Try again" })).toHaveCount(0)
    await expect(page).toHaveTitle(`${refused} · Pulse`)
    expect(calls.filter((call) => call.name === "engine_open_cockpit")).toHaveLength(1)
    await expectNoAxeFinding(page)
    await page.unroute("**/app/api/call")
    await alert.getByRole("link", { name: "Go to the start page" }).click()
    await expect(heading(page)).toHaveText("All engines", { timeout: 15_000 })
    expect(new URL(page.url()).pathname).toBe("/app")
  })

  test("in German and dark at 320 px: its words, no sideways scroll", async ({ browser }) => {
    const context = await browser.newContext({
      locale: "de-DE",
      colorScheme: "dark",
      viewport: { width: 320, height: 640 },
    })
    try {
      const page = await context.newPage()
      await signIn(page, JOBS, { deployment: "camunda8" })
      await expect(heading(page)).toHaveText(`${C8_ENGINE} · Jobs`, { timeout: 15_000 })
      const scopes = page.getByRole("radiogroup", { name: "Jobs zeigen" })
      await expect(scopes.getByRole("radio", { name: /^Ohne Versuche/ })).toContainText("1")
      await expect(page.getByText("3 gesamt")).toBeVisible()
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)
    } finally {
      await context.close()
    }
  })
})
