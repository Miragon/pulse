import { expect, test, type FrameLocator, type Page } from "@playwright/test"
import { FAILED_ORDER_KEY, INCIDENT_KEY } from "./c8-engine.js"
import {
  asked,
  backgroundLuminance,
  BOARD_ARGS,
  coloursOf,
  drawn,
  engineRow,
  expectAxeClean,
  gate,
  hostLog,
  openCockpit,
  type Scenario,
  screenCalls,
  systemColour,
  tile,
  trail,
} from "./c8-host.js"
import { C8_ENGINE, C8_OPERATE, C8_UNBOARDED_ENGINE, HEALTHY_ENGINE } from "./engines.js"

/**
 * A Camunda 8 cluster in the chat's cockpit of the BUILT bundle (#767, slices C2 to C5 and C7),
 * over the loopback cluster of the Camunda 8 deployment (c8-engine.ts) under its two profiles
 * (camunda8.spec.ts). The landing's row of each cluster reads its overview's health, and a cluster
 * opens at its overview: its verdict as exported, its processes as the engine screen counts them,
 * failed jobs unknown, the head's Overview and Incidents; its incidents a card per process. A row
 * of its processes opens its process: its counts, failed jobs unknown, its diagram's counts per
 * element, "Running" from them, "Throughput" saying why it has none, and its incidents by activity
 * grouped from its counts per element, a group's rows offering no remedy; its running instances
 * open its instance list (C3, camunda8-instances.spec.ts). A cause of its overview opens its cause
 * view (C7): its count, its incident, an explanation and never a plan, a search by ids; its row
 * opens the instance that holds the incident, on its incidents, as an incident opened by its id
 * does. No drill of its views leads into a view no route of the cockpit reads of a cluster, so its
 * jobs, which an engine switch from the stub's keeps (`UNSERVED`), are the one state there (the
 * gate), beside the head's sections, naming the sections that read it, the boards that name it and
 * its Operate, or the sections alone. A board's incident row opens the instance that holds it
 * (C5), on its incidents with that one first, with no write, and the instance's View process opens
 * its process; its history shows the newest steps of its path and pages none. None of it calls a
 * screen feed of the web app's (`engine_screen_*`). Light and dark, German, forced colours, axe.
 */

test.describe.configure({ mode: "default" })

const overview = (app: FrameLocator, engine: string) =>
  app.getByRole("heading", { level: 1, name: `${engine} · Overview` })
const incidents = (app: FrameLocator, engine: string) =>
  app.getByRole("heading", { level: 1, name: `${engine} · Incidents` })
const sections = (app: FrameLocator) => app.getByRole("navigation", { name: "Cockpit sections" })

/** The landing, then the cluster's overview from its row. */
async function overviewOf(page: Page, engine: string, theme?: "light" | "dark") {
  const app = await openCockpit(page, theme === undefined ? {} : { theme })
  await engineRow(app, new RegExp(`^${engine} , `)).click()
  await expect(overview(app, engine)).toBeVisible({ timeout: 15_000 })
  return app
}

/** The cluster's overview, then the process its processes' row opens. */
async function processOf(page: Page, engine: string, scenario: Scenario = {}) {
  const app = await openCockpit(page, scenario)
  await engineRow(app, new RegExp(`^${engine} , `)).click()
  // The process's row, by its name in either language: "Process", "Prozess".
  await app.getByRole("row", { name: /^(Process|Prozess) Order fulfillment/ }).click()
  await expect(app.getByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeVisible({
    timeout: 15_000,
  })
  return app
}

/** A view no route of the cockpit reads of a cluster: its jobs (Q8), which an engine switch keeps. */
const UNSERVED = { view: "jobs" }

/** A row of an incident of a cluster's cause or activity, named by its instance (#767 C7). */
const INCIDENT_ROW = /^Incident of instance /

/** The cluster's overview, then the cause view its top failure's row opens. */
async function causeOf(page: Page, engine: string, theme?: "light" | "dark") {
  const app = await overviewOf(page, engine, theme)
  await app
    .getByRole("row", { name: /^Failures at / })
    .first()
    .click()
  await expect(app.getByRole("heading", { level: 1, name: /Charge payment/ })).toBeVisible({
    timeout: 15_000,
  })
  return app
}

/** The stub's jobs, then the one state of the cluster's that the engine switch keeps. */
async function gateOf(page: Page, engine: string, locale?: string) {
  const app = await openCockpit(page, {
    args: { view: UNSERVED.view, engine: HEALTHY_ENGINE },
    ...(locale === undefined ? {} : { locale }),
  })
  const select = app.getByRole("combobox", { name: /^(Selected engine|Gewählte Engine)$/ })
  await expect(select).toHaveValue(HEALTHY_ENGINE, { timeout: 15_000 })
  await select.selectOption(engine)
  await expect(app.locator("[data-slot=boards-only-engine]")).toBeVisible({ timeout: 15_000 })
  return app
}

test.describe("a Camunda 8 cluster in the chat's cockpit", () => {
  test("the landing reads each cluster's overview, and its row says its state", async ({
    page,
  }) => {
    await asked(true)
    const app = await openCockpit(page)
    for (const engine of [C8_ENGINE, C8_UNBOARDED_ENGINE]) {
      const row = engineRow(app, new RegExp(`^${engine} , `))
      await expect(row).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 })
      await expect(row).not.toHaveAttribute("data-status", "boardsOnly")
    }
    expect(await asked()).toEqual(expect.arrayContaining(["POST /v2/incidents/search"]))
    expect(await screenCalls(page)).toEqual([])
  })

  for (const theme of ["light", "dark"] as const) {
    test(`its overview: the verdict, the processes and the head's two sections (${theme})`, async ({
      page,
    }) => {
      const app = await overviewOf(page, C8_ENGINE, theme)
      await expect(sections(app).getByRole("button")).toHaveText(["Overview", "Incidents"])
      const row = app.getByRole("row", { name: /^Process Order fulfillment/ })
      await expect(row).toBeVisible()
      // Failed jobs unknown on a cluster: a dash, never a 0.
      await expect(row.getByText("—")).toBeVisible()
      expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toEqual(
        expect.arrayContaining(["engine_health_data", "engine_cockpit_overview_data"]),
      )
      expect(await screenCalls(page)).toEqual([])
      const dark = await app.locator("html").evaluate((html) => html.classList.contains("dark"))
      expect(dark).toBe(theme === "dark")
      if (theme === "dark") {
        expect(await backgroundLuminance(row.locator("xpath=ancestor::table[1]"))).toBeLessThan(0.3)
      }
      await expectAxeClean(page, `overview of ${C8_ENGINE} (${theme})`)
    })

    test(`its incidents: a card per process with open incidents (${theme})`, async ({ page }) => {
      const app = await overviewOf(page, C8_ENGINE, theme)
      await sections(app).getByRole("button", { name: "Incidents" }).click()
      await expect(incidents(app, C8_ENGINE)).toBeVisible({ timeout: 15_000 })
      await expect(app.getByRole("button", { name: /^Order fulfillment/ }).first()).toBeVisible()
      expect(await screenCalls(page)).toEqual([])
      await expectAxeClean(page, `incidents of ${C8_ENGINE} (${theme})`)
    })

    test(`its process: its counts, failed jobs unknown, its flow from its counts per element (${theme})`, async ({
      page,
    }) => {
      const app = await processOf(page, C8_ENGINE, { theme })
      const kpis = app.getByRole("group", { name: "Process health" })
      await expect(kpis).toContainText("Running3")
      await expect(kpis).toContainText("Open incidents1")
      await expect(kpis).toContainText("Jobs without retries—")
      // Its incidents by activity, a group per element (#767 C7), whose rows offer no remedy.
      await expect(app.getByRole("heading", { name: "Incidents by activity" })).toBeVisible()
      await app.getByRole("button", { name: /^Charge payment/ }).click()
      const incident = app.getByRole("row", { name: INCIDENT_ROW })
      await expect(incident).toBeVisible({ timeout: 15_000 })
      await expect(incident.getByRole("button", { name: /^(Retry|Resolve)/ })).toHaveCount(0)
      const modes = app.getByRole("radiogroup", { name: "Process flow display" })
      await modes.getByRole("radio", { name: "Running" }).click()
      await app.getByText("Values per activity").click()
      const values = app.getByRole("region", { name: "Values per activity" })
      const charge = values.getByRole("row", { name: /Charge payment/ })
      await expect(charge).toBeVisible()
      if (theme === "dark") {
        expect(await backgroundLuminance(charge.locator("xpath=ancestor::table[1]"))).toBeLessThan(
          0.3,
        )
      }
      await expectAxeClean(page, `process of ${C8_ENGINE}, running (${theme})`)
      await modes.getByRole("radio", { name: /^Throughput/ }).click()
      await expect(
        app.getByText(
          "Throughput needs what each element passed in 30 days, which Pulse does not read from a Camunda 8 cluster.",
        ),
      ).toBeVisible()
      const calls = (await hostLog(page)).toolCalls.map(({ name }) => name)
      expect(calls).toEqual(
        expect.arrayContaining(["engine_process_incidents_data", "engine_activity_incidents_data"]),
      )
      expect(calls).not.toContain("engine_activity_statistics_data")
      expect(await screenCalls(page)).toEqual([])
    })

    test(`a cause: its count and its incident, explained and never planned (${theme})`, async ({
      page,
    }) => {
      const app = await causeOf(page, C8_ENGINE, theme)
      const kpis = app.locator('[data-slot="kpi-strip"]').first()
      await expect(kpis).toContainText("Affected1")
      await expect(app.getByText("the card gateway is unreachable").first()).toBeVisible()
      await expect(app.getByPlaceholder("Filter by ID…")).toBeVisible()
      await expect(app.getByRole("button", { name: /^Explain/ }).first()).toBeVisible()
      await expect(app.getByRole("button", { name: /^Plan/ })).toHaveCount(0)
      const row = app.getByRole("row", { name: INCIDENT_ROW })
      await expect(row).toBeVisible()
      if (theme === "dark") {
        expect(await backgroundLuminance(row.locator("xpath=ancestor::table[1]"))).toBeLessThan(0.3)
      }
      expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toContain(
        "engine_cluster_detail_data",
      )
      expect(await screenCalls(page)).toEqual([])
      await expectAxeClean(page, `cause of ${C8_ENGINE} (${theme})`)
      // Its row opens the instance that holds the incident, on its incidents (C5's view).
      await row.click()
      await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
        timeout: 15_000,
      })
      await expect(app.getByRole("tab", { name: /^Incidents/ })).toHaveAttribute(
        "aria-selected",
        "true",
      )
      await expect(gate(app, C8_ENGINE)).toHaveCount(0)
      await expect(trail(app).getByRole("button")).toHaveText([
        "All engines",
        "Overview",
        /Charge payment/,
      ])
    })
  }

  test("its jobs, kept by an engine switch: the one state beside its sections, its boards and Operate", async ({
    page,
  }) => {
    const app = await gateOf(page, C8_ENGINE)
    await expect(gate(app, C8_ENGINE)).toBeVisible()
    // Inline, a section's root has no trail: the head's row holds the sections that read it.
    await expect(trail(app)).toHaveCount(0)
    await expect(sections(app).getByRole("button")).toHaveText(["Overview", "Incidents"])
    await expect(
      app.getByText(
        "This view reads Camunda 7 engines only. Open Overview or Incidents instead, or a board that names it.",
      ),
    ).toBeVisible()
    const boards = app.getByRole("list", { name: `Boards that name ${C8_ENGINE}` })
    await expect(boards.getByRole("button")).toHaveCount(1)
    const operate = app.getByRole("link", { name: "Open in Operate (opens in a new tab)" })
    await expect(operate).toHaveAttribute("href", C8_OPERATE)
    await expectAxeClean(page, `gate of ${C8_ENGINE}`)
    await sections(app).getByRole("button", { name: "Overview" }).click()
    await expect(overview(app, C8_ENGINE)).toBeVisible({ timeout: 15_000 })
  })

  test("a cluster no board names: the one state names its sections alone, no Operate", async ({
    page,
  }) => {
    const app = await gateOf(page, C8_UNBOARDED_ENGINE)
    await expect(gate(app, C8_UNBOARDED_ENGINE)).toBeVisible()
    await expect(
      app.getByText("This view reads Camunda 7 engines only. Open Overview or Incidents instead."),
    ).toBeVisible()
    await expect(app.getByRole("list", { name: /^Boards that name/ })).toHaveCount(0)
    await expect(app.getByRole("link", { name: /Operate/ })).toHaveCount(0)
  })

  test("in German: the one state's title and its words", async ({ page }) => {
    const app = await gateOf(page, C8_ENGINE, "de-DE")
    await expect(
      app.getByRole("heading", { level: 1, name: `${C8_ENGINE} läuft auf Camunda 8` }),
    ).toBeVisible()
    await expect(
      app.getByText(
        "Diese Ansicht liest nur Camunda-7-Engines. Öffne stattdessen Übersicht oder Incidents, oder ein Board, das sie nennt.",
      ),
    ).toBeVisible()
  })

  test("forced colours: the one state's board list keeps its edge, its marks their colour", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" })
    const app = await gateOf(page, C8_ENGINE)
    const boards = app.getByRole("list", { name: `Boards that name ${C8_ENGINE}` })
    await expect(boards).toBeVisible()
    const canvasText = await systemColour(boards, "CanvasText")
    const edge = await boards.evaluate((el) => {
      const style = getComputedStyle(el)
      return { style: style.borderTopStyle, colour: style.borderTopColor }
    })
    expect(edge).toEqual({ style: "solid", colour: canvasText })
    const state = app.locator("[data-slot=boards-only-engine]")
    const buttonText = await systemColour(boards, "ButtonText")
    const linkText = await systemColour(boards, "LinkText")
    expect(await coloursOf(state.locator("[data-slot=empty-state] svg"))).toEqual([canvasText])
    expect(await coloursOf(boards.locator("svg"))).toEqual([buttonText, buttonText])
    expect(await coloursOf(state.getByRole("link").locator("svg"))).toEqual([linkText])
  })

  for (const theme of ["light", "dark"] as const) {
    test(`a board's incident row opens the instance that holds it, the incident first, no write (${theme})`, async ({
      page,
    }) => {
      const app = await openCockpit(page, { args: BOARD_ARGS, theme })
      await drawn(app)
      await tile(app, "Open incidents").locator("tbody tr[tabindex]").first().click()
      await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
        timeout: 15_000,
      })
      await expect(app.getByRole("tab", { name: /^Incidents/ })).toHaveAttribute(
        "aria-selected",
        "true",
      )
      for (const name of [/^Cancel instance$/, /^Suspend$/]) {
        await expect(app.getByRole("button", { name })).toHaveCount(0)
      }
      expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toContain(
        "engine_instance_detail_data",
      )
      expect(await screenCalls(page)).toEqual([])
      if (theme === "dark") {
        const table = app.getByRole("region", { name: "Incidents of this instance" })
        expect(await backgroundLuminance(table.locator("table"))).toBeLessThan(0.3)
      }
      await expectAxeClean(page, `instance of ${C8_ENGINE} (${theme})`)
    })
  }

  // An incident by its id (C7): its instance, on its incidents, never the incident view's gate.
  test("an incident opened by its id: the instance that holds it, on its incidents", async ({
    page,
  }) => {
    await asked(true)
    const app = await openCockpit(page, {
      args: { view: "incident-detail", incidentId: INCIDENT_KEY, engine: C8_ENGINE },
    })
    await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
      timeout: 15_000,
    })
    const incidents = app.getByRole("tab", { name: /^Incidents/ })
    await expect(incidents).toHaveAttribute("aria-selected", "true")
    await expect(gate(app, C8_ENGINE)).toHaveCount(0)
    expect(await asked()).toContain(`GET /v2/incidents/${INCIDENT_KEY}`)
    await expectAxeClean(page, `incident of ${C8_ENGINE} at its instance`)
  })

  // The process an instance names reads a cluster since C4: View process opens it, never the gate.
  test("an instance's View process opens its process, which reads it", async ({ page }) => {
    const app = await openCockpit(page, {
      args: { view: "instance-detail", processInstanceId: FAILED_ORDER_KEY, engine: C8_ENGINE },
    })
    await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
      timeout: 15_000,
    })
    await app.getByRole("button", { name: "View process" }).click()
    await expect(app.getByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeVisible({
      timeout: 15_000,
    })
    await expect(gate(app, C8_ENGINE)).toHaveCount(0)
    expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toContain(
      "engine_process_incidents_data",
    )
    expect(await screenCalls(page)).toEqual([])
  })

  test("its history: the newest steps of the instance's path, counted, and no Load more", async ({
    page,
  }) => {
    const app = await openCockpit(page, {
      args: { view: "history", processInstanceId: FAILED_ORDER_KEY, engine: C8_ENGINE },
    })
    await expect(app.getByText(/^\d+ activit(?:y|ies)$/)).toBeVisible({ timeout: 15_000 })
    await expect(app.getByRole("button", { name: /Load more/ })).toHaveCount(0)
    const called = (await hostLog(page)).toolCalls.map(({ name }) => name)
    expect(called).not.toContain("engine_query_historic_activity_instances")
    expect(await screenCalls(page)).toEqual([])
    await expectAxeClean(page, `history of ${C8_ENGINE}`)
  })
})
