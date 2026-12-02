import { expect, test, type FrameLocator, type Page } from "@playwright/test"
import {
  backgroundLuminance,
  engineRow,
  expectAxeClean,
  gate,
  hostLog,
  openCockpit,
  screenCalls,
  trail,
} from "./c8-host.js"
import { C8_ENGINE } from "./engines.js"

/**
 * A Camunda 8 cluster's instance list in the chat's cockpit of the BUILT bundle (#767, slice C3),
 * over the loopback cluster of the Camunda 8 deployment (c8-engine.ts): the overview's running
 * instances open the cluster's running instances, each row naming its process and version, its
 * chips counting what the cluster counts and its suspension unread ("—"), its search a whole
 * business key; a process's Instances open that process's, across its versions, and so does its
 * process view's View running instances (C4). A row opens its instance, which the cockpit reads of
 * a cluster too (C5), under the stack's crumbs, never the one state. None of it calls a screen feed
 * of the web app's (`engine_screen_*`). Light and dark, German, axe.
 */

test.describe.configure({ mode: "default" })

const running = (app: FrameLocator) =>
  app.getByRole("heading", { level: 1, name: "Running instances" })

/** The landing, then the cluster's overview from its row. */
async function overviewOf(page: Page, theme: "light" | "dark" = "light", locale = "en-US") {
  const app = await openCockpit(page, { theme, locale })
  await engineRow(app, new RegExp(`^${C8_ENGINE} , `)).click()
  await expect(app.getByRole("heading", { level: 1, name: /Overview|Übersicht/ })).toBeVisible({
    timeout: 15_000,
  })
  return app
}

/** The cluster's overview, then its running instances by the overview's figure. */
async function instancesOf(page: Page, theme: "light" | "dark" = "light") {
  const app = await overviewOf(page, theme)
  await app.getByRole("button", { name: /^Running instances/ }).click()
  await expect(running(app)).toBeVisible({ timeout: 15_000 })
  return app
}

test.describe("a Camunda 8 cluster's instance list in the chat's cockpit", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`the overview's running instances open the cluster's, each row its process (${theme})`, async ({
      page,
    }) => {
      const app = await instancesOf(page, theme)
      const region = app.getByRole("region", { name: "Running instances", exact: true })
      await expect(region.getByRole("row", { name: /^Instance / }).first()).toBeVisible()
      await expect(region.getByText("Order fulfillment").first()).toBeVisible()
      const scopes = app.getByRole("radiogroup", { name: "Show instances" })
      // Its suspension is unread on a cluster: a dash, never a 0.
      await expect(scopes.getByRole("radio", { name: /^Suspended/ })).toContainText("—")
      await expect(app.getByPlaceholder("Search by whole business key…")).toBeVisible()
      const calls = (await hostLog(page)).toolCalls.map(({ name }) => name)
      expect(calls).toContain("engine_process_instances_data")
      expect(await screenCalls(page)).toEqual([])
      const dark = await app.locator("html").evaluate((html) => html.classList.contains("dark"))
      expect(dark).toBe(theme === "dark")
      if (theme === "dark") {
        expect(await backgroundLuminance(region.locator("table"))).toBeLessThan(0.3)
      }
      await expectAxeClean(page, `instances of ${C8_ENGINE} (${theme})`)
    })
  }

  test("its With incident chip lists the instances with an open incident; Suspended says why it lists none", async ({
    page,
  }) => {
    const app = await instancesOf(page)
    const scopes = app.getByRole("radiogroup", { name: "Show instances" })
    await scopes.getByRole("radio", { name: /^With incident/ }).click()
    const region = app.getByRole("region", { name: "Running instances", exact: true })
    await expect(region.getByRole("row", { name: /^Instance / })).toHaveCount(1, {
      timeout: 15_000,
    })
    await scopes.getByRole("radio", { name: /^Suspended/ }).click()
    await expect(
      app.getByText("Pulse doesn't read a Camunda 8 cluster's suspended instances."),
    ).toBeVisible()
    await expectAxeClean(page, `instances of ${C8_ENGINE} without suspension`)
  })

  test("a process's Instances open that process's, and a row opens its instance, which reads it", async ({
    page,
  }) => {
    const app = await overviewOf(page)
    await app.getByRole("button", { name: /^Instances \(Process Order fulfillment/ }).click()
    await expect(
      app.getByRole("table", { name: "Running instances of Order fulfillment" }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(app.getByRole("columnheader", { name: "Version" })).toBeVisible()
    const row = app.getByRole("row", { name: /^Instance / }).first()
    // Its business key, which the instance's title names.
    const businessKey = /ORD-\d+/.exec((await row.textContent()) ?? "")?.[0] ?? "ORD-"
    await row.click()
    await expect(app.getByRole("heading", { level: 1, name: new RegExp(businessKey) })).toBeVisible(
      { timeout: 15_000 },
    )
    await expect(gate(app, C8_ENGINE)).toHaveCount(0)
    await expect(trail(app).getByRole("button")).toHaveText([
      "All engines",
      "Overview",
      "Instances",
    ])
    expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toContain(
      "engine_instance_detail_data",
    )
    expect(await screenCalls(page)).toEqual([])
  })

  // The process view reads a cluster since C4: its View running instances opens its instances.
  test("a process's View running instances opens its instances under the process's crumb", async ({
    page,
  }) => {
    const app = await overviewOf(page)
    await app.getByRole("row", { name: /^Process Order fulfillment/ }).click()
    await expect(app.getByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeVisible({
      timeout: 15_000,
    })
    await app.getByRole("button", { name: "View running instances", exact: true }).click()
    await expect(
      app.getByRole("table", { name: "Running instances of Order fulfillment" }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(gate(app, C8_ENGINE)).toHaveCount(0)
    await expect(trail(app).locator('[aria-current="page"]')).toHaveText("Instances")
    await expect(trail(app).getByRole("button")).toHaveText([
      "All engines",
      "Overview",
      "Order fulfillment",
    ])
    expect(await screenCalls(page)).toEqual([])
  })

  test("in German: its unread suspension and its search", async ({ page }) => {
    const app = await overviewOf(page, "light", "de-DE")
    await app.getByRole("button", { name: /^Laufende Instanzen/ }).click()
    await expect(app.getByRole("heading", { level: 1, name: "Laufende Instanzen" })).toBeVisible({
      timeout: 15_000,
    })
    await expect(app.getByPlaceholder("Nach ganzem Geschäftsschlüssel suchen…")).toBeVisible()
    const scopes = app.getByRole("radiogroup", { name: "Instanzen zeigen" })
    await expect(scopes.getByRole("radio", { name: /^Ausgesetzt/ })).toHaveAttribute(
      "title",
      "Ausgesetzte Instanzen eines Camunda-8-Clusters liest Pulse nicht.",
    )
  })
})
