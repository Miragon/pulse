import { expect, test, type FrameLocator, type Page } from "@playwright/test"
import { FAILED_ORDER_KEY, INCIDENT_KEY } from "./c8-engine.js"
import {
  asked,
  backgroundLuminance,
  BOARD_ARGS,
  callsForCamunda8,
  drawn,
  engineRow,
  expectAxeClean,
  gate,
  hostLog,
  openCockpit,
  processOf,
  type Scenario,
  screenCalls,
  systemColour,
  tile,
  trail,
} from "./c8-host.js"
import { C8_ENGINE, C8_UNBOARDED_ENGINE, HEALTHY_ENGINE } from "./engines.js"

/**
 * A Camunda 8 cluster in the chat's cockpit of the BUILT bundle (#767, slices C2 to C5 and C7),
 * over the loopback cluster of the Camunda 8 deployment (c8-engine.ts) under its two profiles
 * (camunda8.spec.ts). The landing's row of each cluster reads its overview's health, and a cluster
 * opens at its overview: its verdict as exported, its processes as the engine screen counts them,
 * with their jobs without retries (#841 J5), the head's Overview, Incidents and Jobs; its incidents
 * a card per process. A row of its processes opens its process: its counts, its jobs without
 * retries a drill to them in its jobs view, its diagram's counts per element, "Running" from them
 * with each element's jobs without retries (#841 J6) and open user tasks (U3),
 * "Throughput" saying why it has none, and its incidents by activity
 * grouped from its counts per element, a group's rows offering no remedy; its running instances
 * open its instance list (C3, camunda8-instances.spec.ts). A cause of its overview opens its cause
 * view (C7): its count, its incident, an explanation and never a plan, a search by ids; its row
 * opens the instance that holds the incident, on its incidents, as an incident opened by its id
 * does. Its jobs (#841 J4), which an engine switch from the stub's keeps, list its open jobs, those
 * without retries first, each segment counted, with no retry and no row's hand-off, the triage's
 * hand-off beside them since the model lists a cluster's jobs (#841 M6), a row opening its
 * instance, and under forced colours its open tab keeps its bar and a tone's icon its text's
 * colour, and its process's jobs without retries open there, those of the failed order alone; no
 * view of the cockpit shows a cluster its one state (the gate) any more. A board's
 * incident row opens the instance that holds it (C5), on its incidents with that one first, with no
 * write, and the instance's View process opens its process; its history shows the newest steps of
 * its path and pages none. None of it calls a screen feed of the web app's (`engine_screen_*`).
 * Light and dark, German, forced colours (its jobs), axe.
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

/** The stub's jobs, then the cluster's, which the engine switch keeps (#841 J4). */
async function jobsOf(page: Page, engine: string, scenario: Scenario = {}) {
  const app = await openCockpit(page, {
    args: { view: "jobs", engine: HEALTHY_ENGINE },
    ...scenario,
  })
  const select = app.getByRole("combobox", { name: /^(Selected engine|Gewählte Engine)$/ })
  await expect(select).toHaveValue(HEALTHY_ENGINE, { timeout: 15_000 })
  await select.selectOption(engine)
  await expect(app.getByRole("heading", { level: 1, name: `${engine} · Jobs` })).toBeVisible({
    timeout: 15_000,
  })
  return app
}

test.describe("a Camunda 8 cluster in the chat's cockpit", () => {
  test("the landing reads each cluster's overview, and its row says its state", async ({
    page,
  }) => {
    const app = await openCockpit(page)
    for (const engine of [C8_ENGINE, C8_UNBOARDED_ENGINE]) {
      const row = engineRow(app, new RegExp(`^${engine} , `))
      await expect(row).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 })
      await expect(row).not.toHaveAttribute("data-status", "boardsOnly")
    }
    const read = (await callsForCamunda8(page)).map(({ name, arguments: { engine } }) => [
      name,
      engine,
    ])
    for (const engine of [C8_ENGINE, C8_UNBOARDED_ENGINE]) {
      expect(read).toEqual(
        expect.arrayContaining([
          ["engine_health_data", engine],
          ["engine_cockpit_overview_data", engine],
        ]),
      )
    }
    expect(await screenCalls(page)).toEqual([])
  })

  for (const theme of ["light", "dark"] as const) {
    test(`its overview: the verdict, the processes and the head's three sections (${theme})`, async ({
      page,
    }) => {
      const app = await overviewOf(page, C8_ENGINE, theme)
      await expect(sections(app).getByRole("button")).toHaveText(["Overview", "Incidents", "Jobs"])
      const row = app.getByRole("row", { name: /^Process Order fulfillment/ })
      await expect(row).toBeVisible()
      // Its jobs without retries counted (#841 J5): the failed order's, never a dash.
      await expect(row).toContainText("Has jobs without retries")
      await expect(row.getByText("—")).toHaveCount(0)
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

    test(`its process: its counts, its flow from its counts per element (${theme})`, async ({
      page,
    }) => {
      const app = await processOf(page, C8_ENGINE, { theme })
      const kpis = app.getByRole("group", { name: "Process health" })
      await expect(kpis).toContainText("Running3")
      await expect(kpis).toContainText("Open incidents1")
      await expect(kpis).toContainText("Jobs without retries1")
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
      // Each element's jobs without retries, as on Camunda 7 (#841 J6): the failed order's; and
      // its open user tasks (U3), none at a service task, which reads none.
      await expect(values.getByRole("columnheader", { name: "Jobs without retries" })).toBeVisible()
      await expect(values.getByRole("columnheader", { name: "Open user tasks" })).toBeVisible()
      await expect(charge.getByRole("cell").nth(-2)).toHaveText("1")
      await expect(charge.getByRole("cell").last()).toHaveText("0")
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

  for (const theme of ["light", "dark"] as const) {
    test(`its jobs, kept by an engine switch: those without retries first, each counted, no write, the triage and a failed job's ticket draft (${theme})`, async ({
      page,
    }) => {
      await asked(true)
      const app = await jobsOf(page, C8_ENGINE, { theme })
      await expect(sections(app).getByRole("button")).toHaveText(["Overview", "Incidents", "Jobs"])
      const scopes = app.getByRole("radiogroup", { name: "Show jobs" })
      await expect(scopes.getByRole("radio", { name: /^All/ })).toContainText("3")
      await expect(scopes.getByRole("radio", { name: /^Without retries/ })).toContainText("1")
      const rows = app.getByRole("row", { name: /^Job at Charge payment, instance / })
      await expect(rows).toHaveCount(3)
      // The order failed for good comes first, its error in its row.
      await expect(rows.first()).toContainText("the card gateway is unreachable")
      // A cluster is read-only: no retry. The model lists its jobs (#841 M6), so the triage hands
      // off, and drafts the incident of a job without retries by its key (#941), so that row's
      // menu holds its ticket draft, never the explanation of a stack trace only Camunda 7 reads.
      await expect(app.getByRole("button", { name: /^Retry job/ })).toHaveCount(0)
      await expect(app.getByRole("button", { name: /^Assess/ })).toHaveCount(1)
      const more = app.getByRole("button", { name: /^More actions/ })
      await expect(more).toHaveCount(1)
      await expect(rows.first().getByRole("button", { name: /^More actions/ })).toHaveCount(1)
      await more.click()
      const menu = app.getByRole("menu")
      await expect(menu.getByRole("menuitem")).toHaveText(["Draft ticket in chat"])
      await menu.getByRole("menuitem", { name: "Draft ticket in chat" }).click()
      await expect(menu).toHaveCount(0)
      expect((await hostLog(page)).methods).toContain("ui/message")
      // The entry hands off and opens nothing: the jobs stay on screen.
      await expect(
        app.getByRole("heading", { level: 1, name: `${C8_ENGINE} · Jobs` }),
      ).toBeVisible()
      await expect(rows).toHaveCount(3)
      // The cluster's job search (its $exists and $neq): the floor answers the second theme's run.
      if (theme === "light") {
        expect(await asked()).toEqual(expect.arrayContaining(["POST /v2/jobs/search"]))
      }
      expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toContain("engine_jobs_data")
      expect(await screenCalls(page)).toEqual([])
      await expect(gate(app, C8_ENGINE)).toHaveCount(0)
      if (theme === "dark") {
        expect(
          await backgroundLuminance(rows.first().locator("xpath=ancestor::table[1]")),
        ).toBeLessThan(0.3)
      }
      await expectAxeClean(page, `jobs of ${C8_ENGINE} (${theme})`)
    })
  }

  test("its jobs without retries: the failed order's alone, whose row opens its instance", async ({
    page,
  }) => {
    const app = await jobsOf(page, C8_ENGINE)
    await asked(true)
    await app
      .getByRole("radiogroup", { name: "Show jobs" })
      .getByRole("radio", { name: /^Without retries/ })
      .click()
    const rows = app.getByRole("row", { name: /^Job at Charge payment, instance / })
    await expect(rows).toHaveCount(1, { timeout: 15_000 })
    await expect(app.getByText("1 without retries")).toBeVisible()
    // Its page is the cluster's search of the jobs without retries ($lte), its own floor's.
    expect(await asked()).toEqual(expect.arrayContaining(["POST /v2/jobs/search"]))
    await rows.first().click()
    await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
      timeout: 15_000,
    })
  })

  test("its process's jobs without retries open in its jobs view, the failed order's alone", async ({
    page,
  }) => {
    const app = await processOf(page, C8_ENGINE)
    const kpis = app.getByRole("group", { name: "Process health" })
    await expect(kpis).toContainText("Jobs without retries1")
    await kpis.getByRole("button", { name: /Jobs without retries/ }).click()
    await expect(app.getByRole("heading", { level: 1, name: `${C8_ENGINE} · Jobs` })).toBeVisible({
      timeout: 15_000,
    })
    await expect(app.getByRole("row", { name: /^Job at Charge payment, instance / })).toHaveCount(1)
    await expect(app.getByText("1 without retries")).toBeVisible()
  })

  test("in German: the jobs' words, its segments counted", async ({ page }) => {
    const app = await jobsOf(page, C8_ENGINE, { locale: "de-DE" })
    const scopes = app.getByRole("radiogroup", { name: "Jobs zeigen" })
    await expect(scopes.getByRole("radio", { name: /^Alle/ })).toContainText("3")
    await expect(scopes.getByRole("radio", { name: /^Ohne Versuche/ })).toContainText("1")
    await expect(app.getByText("3 gesamt")).toBeVisible()
    await expectAxeClean(page, `jobs of ${C8_ENGINE} (de)`)
  })

  test("forced colours: its open Jobs tab keeps its bar in Highlight, a tone's icon its text's colour", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" })
    const app = await jobsOf(page, C8_ENGINE)
    const jobs = sections(app).getByRole("button", { name: "Jobs" })
    await expect(jobs).toHaveAttribute("aria-current", "page")
    const highlight = await systemColour(jobs, "Highlight")
    const bar = await jobs.evaluate((el) => {
      const style = getComputedStyle(el)
      return `${style.borderBottomStyle} ${style.borderBottomWidth} ${style.borderBottomColor}`
    })
    expect(bar).toBe(`solid 2px ${highlight}`)
    // The segment without retries and the failed order's retries: each icon of its own shape.
    const toned = app.locator(
      ':is([data-slot="segmented-option"], [data-slot="count-figure"]) svg[class*="text-danger"]',
    )
    await expect(toned).toHaveCount(2)
    const system = [
      await systemColour(jobs, "CanvasText"),
      await systemColour(jobs, "ButtonText"),
      await systemColour(jobs, "HighlightText"),
    ]
    for (const icon of await toned.all()) {
      const [own, text] = await icon.evaluate((el) => [
        getComputedStyle(el).color,
        getComputedStyle(el.parentElement!).color,
      ])
      expect([own === text, system.includes(own)]).toEqual([true, true])
    }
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
