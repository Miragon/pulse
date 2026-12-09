import { expect, test, type Page } from "@playwright/test"
import { c8Requests, FAILED_ORDER_KEY, INCIDENT_KEY, QUIET_ORDER_KEY } from "../c8-engine.js"
import { C8_CONTROL_ENV, C8_ENGINE, C8_OPERATE, C8_UNBOARDED_ENGINE } from "../engines.js"
import {
  collectErrors,
  expectNoAxeFinding,
  navEntry,
  sectionEntry,
  recordCalls,
  rendered,
  signIn,
} from "./web-sim.js"

/**
 * The web app's screens on a Camunda 8 engine (D10, step 17 of the plan), on the `camunda8`
 * deployment over test:host's loopback cluster (c8-engine.ts and its world, c8-world.ts): the page
 * reads a Camunda 8 engine whole, the chat its overview, incidents, a cause, process, an instance
 * and its history (camunda8-cockpit.spec.ts) and its instance list (camunda8-instances.spec.ts).
 * Its engine screen lists "Order fulfillment" with three running orders, one with an incident; the
 * navigation offers its processes, its incidents (#767 C2) and its jobs (#841 J4, their page
 * camunda8-jobs.spec.ts); its incidents are the page's incident screen narrowed to the cluster
 * (#671 S7b), whose row opens its cause in the same scope, whose row opens the instance with the
 * incident in focus, whose card leads back to the cause, a cause's old address giving way to its
 * own, which a reload keeps; an incident the page knows by its id alone leads to its instance too,
 * through the cockpit's start of it (C7). Its process screen draws the Zeebe diagram with its counts and lists the
 * running orders; the cluster stops counting at 10,000 ended orders, so Ended and All read as a
 * lower bound ("10k+", "≥ 10,000" and "≥ 10,003" in their titles). The instance screen of ORD-7001 shows its
 * incident, its card's text read in place; that of ORD-7003, past the 1,000 variables the cluster's
 * read gives, counts its Variables tab alone as a lower bound (step 22 of #670), every other tab
 * exactly. Nothing writes, axe finds nothing, German too, and no
 * screen widens the page at 390 or 320 px (WCAG 1.4.10).
 */

const ENGINE = `/app/engines/${C8_ENGINE}`
const PROCESS = `${ENGINE}/processes/pulse-order`
const INSTANCE = `${ENGINE}/instances/${FAILED_ORDER_KEY}`

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const scope = (page: Page, name: RegExp) => page.getByRole("radio", { name })

/** The path and query the page's address shows. */
const here = (page: Page) => {
  const url = new URL(page.url())
  return `${url.pathname}${url.search}`
}

/** Whether the page scrolls sideways: no screen may widen it (WCAG 1.4.10). */
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

/** What the cluster was asked since the last forget. */
const asked = (forget = false) => {
  const control = process.env[C8_CONTROL_ENV]
  if (!control) throw new Error(`${C8_CONTROL_ENV} is unset. Run via \`playwright test\``)
  return c8Requests(control, forget)
}

test.describe("the screens of a Camunda 8 engine", () => {
  test("its processes and verdict, its incidents and jobs offered, and the way into a process", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, ENGINE, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText(C8_ENGINE, { timeout: 15_000 })
    await expect(page.locator("[data-slot=engine-product]")).toHaveText("Camunda 8 8.9.28")
    const processes = page.getByRole("table", { name: "Processes" })
    await expect(processes.getByRole("row", { name: /^Process Order fulfillment/ })).toBeVisible()
    // Its open incidents, which the cluster never copies, beside its instances with incident.
    await expect(
      processes
        .getByRole("row", { name: /^Process Order fulfillment/ })
        .locator("[data-part=root-incident-count]"),
    ).toHaveText(/^1/)
    // Its jobs have their page (#841 J4): no line says where they show.
    await expect(page.getByText(/show at their instances/)).toHaveCount(0)
    // Its verdict in its bar, the server's over its open incident as exported (#767).
    await expect(page.locator("[data-part=engine-verdict]")).toHaveText("Degraded")
    // The profile names its Operate: the engine's own web app.
    await expect(
      page.getByRole("link", { name: "Open in Operate (opens in a new tab)" }),
    ).toHaveAttribute("href", C8_OPERATE)
    // Its section is its processes, its incidents (#767 C2) and its jobs (#841 J4) beside it.
    await expect(navEntry(page, "Processes")).toHaveAttribute("aria-current", "page")
    await expect(sectionEntry(page, "Incidents")).toHaveCount(1)
    await expect(navEntry(page, "Jobs")).toHaveCount(1)
    await expect(page.getByText("boards only")).toHaveCount(0)
    // The page's own screen, never a view of the cockpit's.
    expect(calls.filter((call) => call.name === "engine_open_cockpit")).toEqual([])
    expect(calls.filter((call) => call.arguments?.engine === C8_ENGINE).map((c) => c.name)).toEqual(
      ["engine_screen_processes_data", "engine_screen_verdict_data"],
    )
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)

    await processes.getByRole("row", { name: /^Process Order fulfillment/ }).click()
    await expect(heading(page)).toHaveText("Order fulfillment", { timeout: 15_000 })
    expect(here(page)).toBe(PROCESS)
  })

  test("its incidents: the incident screen of the cluster alone, a row its cause, the cause's row its instance", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    await signIn(page, `${ENGINE}/incidents`, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText(`${C8_ENGINE} · Incidents`, { timeout: 15_000 })
    await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    const row = page
      .getByRole("table", { name: "Incidents by cause" })
      .getByRole("row", { name: /^Job no retries at .+ in Order fulfillment: / })
    await expect(row).toBeVisible({ timeout: 15_000 })
    // The incident screen over the cluster alone (#671 S7b), no cockpit of its incidents.
    const reads = calls.filter((call) => call.name === "engine_screen_causes_data")
    expect(new Set(reads.map((call) => call.arguments?.engine))).toEqual(new Set([C8_ENGINE]))
    expect(calls.map((call) => call.name)).not.toContain("engine_open_cockpit")
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
    await row.click()
    // Its cause, in the scope it was clicked in: the cluster's incidents narrowed to it.
    await expect(heading(page)).toContainText("Charge payment", { timeout: 15_000 })
    expect(new URL(page.url()).pathname).toBe(`${ENGINE}/incidents`)
    const cause = here(page)
    const { searchParams } = new URL(page.url())
    expect([...searchParams.keys()]).toEqual(["process", "element", "type", "signature"])
    await expect(sectionEntry(page, "Incidents")).toHaveAttribute("aria-current", "page")
    await expectNoAxeFinding(page)
    // Its row opens the instance that holds the incident, the incident in focus at its address.
    await page
      .getByRole("table", { name: "Incidents with this cause" })
      .getByRole("row", { name: /^Incident in instance/ })
      .first()
      .click()
    await expect(heading(page)).toHaveText("ORD-7001", { timeout: 15_000 })
    expect(new URL(page.url()).pathname).toBe(`${INSTANCE}/incidents/${INCIDENT_KEY}`)
    // The card in focus leads back to every incident with its cause, as on Camunda 7, in the
    // process that holds it: the cause the row opened (#671 S8).
    await page.getByRole("link", { name: /^All with this cause/ }).click()
    await expect(heading(page)).toContainText("Charge payment", { timeout: 15_000 })
    expect(here(page)).toBe(cause)
    // The cause's old address gives way to its own in its entry, and a reload keeps it.
    const old = new URLSearchParams([
      ["activity", searchParams.get("element") ?? ""],
      ["type", searchParams.get("type") ?? ""],
      ["signature", searchParams.get("signature") ?? ""],
    ])
    const element = new URLSearchParams(
      [...old].map(([key, value]) => [key === "activity" ? "element" : key, value]),
    )
    await page.goto(new URL(`${ENGINE}/incidents/cause?${old.toString()}`, page.url()).toString())
    await expect(heading(page)).toContainText("Charge payment", { timeout: 15_000 })
    expect(here(page)).toBe(`${ENGINE}/incidents?${element.toString()}`)
    await page.reload()
    await expect(heading(page)).toContainText("Charge payment", { timeout: 15_000 })
    expect(here(page)).toBe(`${ENGINE}/incidents?${element.toString()}`)
    expect(cause.startsWith(`${ENGINE}/incidents?process=`)).toBe(true)
    expect(errors).toEqual([])
  })

  test("an incident known by its id alone: the instance that holds it, the incident in focus", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    const byId = `/app/cockpit?view=incident-detail&engine=${C8_ENGINE}&incidentId=${INCIDENT_KEY}`
    await signIn(page, byId, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText("ORD-7001", { timeout: 15_000 })
    expect(new URL(page.url()).pathname).toBe(`${INSTANCE}/incidents/${INCIDENT_KEY}`)
    // Found through the cockpit's start, which opens it at its instance (#767 C7).
    expect(calls.map((call) => call.name)).toContain("engine_open_cockpit")
    expect(calls.map((call) => call.name)).not.toContain("engine_incident_detail_data")
    await rendered(page)
    expect(errors).toEqual([])
  })

  test("a process: its diagram, its running orders, and the ended ones the cluster stopped counting", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await signIn(page, PROCESS, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText("Order fulfillment", { timeout: 15_000 })
    await expect(page.getByRole("img", { name: "Diagram of Order fulfillment v2" })).toContainText(
      "Charge payment",
    )
    const table = page.getByRole("table", { name: "Instances" })
    await expect(table.getByRole("row", { name: /ORD-7001/ })).toBeVisible({ timeout: 15_000 })
    await expect(scope(page, /^Running 3$/)).toBeVisible()
    await expect(scope(page, /^With incident 1$/)).toBeVisible()
    // A count the cluster stopped at: compact, the lower bound in its title.
    // All counts the running orders and the ended ones the cluster counted: a lower bound too.
    for (const [name, bound] of [
      [/^Ended 10k\+$/, /^≥\s10,000$/u],
      [/^All 10k\+$/, /^≥\s10,003$/u],
    ] as const) {
      const count = scope(page, name).locator("[data-part=segment-count]")
      await expect(count).toHaveAttribute("title", bound)
    }
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)

    // The ended orders the cluster lists, a page of 50 and Load more.
    await scope(page, /^Ended/).click()
    await expect(table.locator("tbody > tr")).toHaveCount(50, { timeout: 15_000 })
    await expect(page).toHaveURL(/scope=ended/)
    await page.getByRole("button", { name: "Load more" }).click()
    await expect(table.locator("tbody > tr")).toHaveCount(100, { timeout: 15_000 })
  })

  test("an instance with its incident, its text read in place, the way back to its process", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await asked(true)
    await signIn(page, INSTANCE, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText("ORD-7001", { timeout: 15_000 })
    const tabs = page.getByRole("tablist")
    await expect(tabs.getByRole("tab", { name: /^Incidents/ })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    await expect(page.getByText("the card gateway is unreachable").first()).toBeVisible()
    await expect(page.getByRole("img", { name: /^Diagram of / })).toContainText("Charge payment")
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
    // No write: no retry and no hand-off.
    await expect(page.getByRole("button", { name: /retry|resolve|ask|chat/i })).toHaveCount(0)

    // The incident in focus at its address under the instance: its text read from the cluster.
    await page.goto(new URL(`${INSTANCE}/incidents/${INCIDENT_KEY}`, page.url()).toString())
    await expect(heading(page)).toHaveText("ORD-7001", { timeout: 15_000 })
    await expect.poll(asked).toContain(`GET /v2/incidents/${INCIDENT_KEY}`)

    await page
      .getByRole("link", { name: /Order fulfillment/ })
      .first()
      .click()
    await expect(heading(page)).toHaveText("Order fulfillment", { timeout: 15_000 })
  })

  test("an instance past the variables the cluster reads: its Variables tab alone counts at least", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await signIn(page, `${ENGINE}/instances/${QUIET_ORDER_KEY}`, { deployment: "camunda8" })
    await expect(heading(page)).toHaveText("ORD-7003", { timeout: 15_000 })
    const tabs = page.getByRole("tablist")
    await expect(tabs.getByRole("tab", { name: /^Variables\s*at least 1,000$/ })).toBeVisible({
      timeout: 15_000,
    })
    // The lists the cluster gave whole count exactly: its path, its incidents, where it waits (the
    // charge and its review, a Camunda user task).
    await expect(tabs.getByRole("tab", { name: /^History\s*3$/ })).toBeVisible()
    await expect(tabs.getByRole("tab", { name: /^Incidents\s*0$/ })).toBeVisible()
    await expect(tabs.getByRole("tab", { name: /^Waiting\s*2$/ })).toBeVisible()
    await expect(tabs.getByText(/at least/)).toHaveCount(1)
    await expect(
      page.getByText("Some lists are cut off, so Pulse shows only part of them."),
    ).toHaveCount(1)
    await rendered(page)
    expect(errors).toEqual([])
    await expectNoAxeFinding(page)
  })

  test("in German, at 390 px: the engine screen and the lower bound", async ({ browser }) => {
    const context = await browser.newContext({
      locale: "de-DE",
      viewport: { width: 390, height: 780 },
    })
    try {
      const page = await context.newPage()
      await signIn(page, `/app/engines/${C8_UNBOARDED_ENGINE}`, { deployment: "camunda8" })
      await expect(heading(page)).toHaveText(C8_UNBOARDED_ENGINE, { timeout: 15_000 })
      await expect(page.getByRole("table", { name: "Prozesse" })).toBeVisible()
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)
      await page.goto(
        new URL(`/app/engines/${C8_UNBOARDED_ENGINE}/processes/pulse-order`, page.url()).toString(),
      )
      const count = scope(page, /^Beendet/).locator("[data-part=segment-count]")
      await expect(count).toHaveAttribute("title", /^≥\s10\.000$/u, { timeout: 15_000 })
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await expectNoAxeFinding(page)
    } finally {
      await context.close()
    }
  })

  test("at 320 px: the engine screen and the process screen with its lower bound", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } })
    try {
      const page = await context.newPage()
      await signIn(page, ENGINE, { deployment: "camunda8" })
      await expect(heading(page)).toHaveText(C8_ENGINE, { timeout: 15_000 })
      await expect(page.getByRole("table", { name: "Processes" })).toBeVisible()
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
      await page.goto(new URL(PROCESS, page.url()).toString())
      await expect(scope(page, /^Ended 10k\+$/)).toBeVisible({ timeout: 15_000 })
      await rendered(page)
      expect(await scrollsSideways(page)).toBe(false)
    } finally {
      await context.close()
    }
  })
})
