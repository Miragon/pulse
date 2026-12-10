import { expect, test, type Locator } from "@playwright/test"
import { LONG_ORDER_KEY } from "./c8-engine.js"
import {
  backgroundLuminance,
  BOARD_ARGS,
  callsForCamunda8,
  drawn,
  engineRow,
  expectAxeClean,
  hostLog,
  openCockpit,
  screenCalls,
  systemColour,
  tile,
} from "./c8-host.js"
import { C8_ENGINE, C8_UNBOARDED_ENGINE, HEALTHY_ENGINE } from "./engines.js"

/**
 * Camunda 8 on the landing and on a board in the BUILT bundle; its overview, incidents, process, an
 * instance and its history in the cockpit, and the one state of its other views,
 * camunda8-cockpit.spec.ts. The deployment
 * (global-setup.ts) sets the stub engine beside a loopback Camunda 8 cluster (c8-engine.ts) under
 * two profiles of the client credentials grant: `c8-orders`, which the board `orders` names and
 * whose profile names its Operate, and `c8-billing`, which no board names. The landing's rows fit a
 * phone's width. The board shows the cluster's numbers, its instances by keys of 16 to 19 digits
 * and its Zeebe diagram; its tiles' counts of instances without an incident open nothing, since no
 * list shows only those, while its diagram's process and a count of a process open its process
 * (#767 C4), a row of its instances or its incidents opens that instance (C5,
 * camunda8-cockpit.spec.ts), its count with incident its incidents (#671 S9) and its chip its
 * overview (C2). None of it calls a screen feed of the web app's (`engine_screen_*`), which would
 * show the engine whole. Dark, forced colours, axe.
 */

test.describe.configure({ mode: "default" })

/**
 * Each engine row of the landing at its width: the engine's name whole, what the row says whole
 * and inside the row, and its arrow inside the row (WCAG 1.4.10 at 320 px).
 */
async function engineRowsAt(engines: Locator) {
  return await engines.evaluate(async (el) => {
    await document.fonts.ready
    const inside = (child: Element | null, row: DOMRect) => {
      const box = child?.getBoundingClientRect()
      return box !== undefined && box.left >= row.left - 0.5 && box.right <= row.right + 0.5
    }
    return [...el.querySelectorAll<HTMLElement>("button")].map((button) => {
      const row = button.getBoundingClientRect()
      const name = button.querySelector<HTMLElement>(".font-semibold")!
      const status = button.querySelector<HTMLElement>("[data-part=engine-status]")!
      return {
        name: name.textContent,
        nameWhole: name.clientWidth > 0 && name.scrollWidth <= name.clientWidth,
        statusWhole: status.scrollWidth <= status.clientWidth && inside(status, row),
        arrowInside: inside(button.querySelector("svg:last-of-type"), row),
        rowFits: button.scrollWidth <= button.clientWidth,
      }
    })
  })
}

test.describe("the landing's Camunda 8 rows at 320 px", () => {
  for (const locale of ["en-US", "de-DE"]) {
    test(`name each engine whole, its words and its arrow inside the row (${locale})`, async ({
      page,
    }) => {
      const app = await openCockpit(page, { args: { view: "landing" }, locale, width: 320 })
      const engines = app.getByRole("region", { name: "Engines" })
      await expect(engines.getByRole("button")).toHaveCount(3, { timeout: 15_000 })
      await expect(engineRow(app, new RegExp(`^${HEALTHY_ENGINE} , `))).not.toHaveAttribute(
        "aria-busy",
        "true",
      )
      const rows = await engineRowsAt(engines)
      expect(rows.map(({ name }) => name)).toEqual([HEALTHY_ENGINE, C8_ENGINE, C8_UNBOARDED_ENGINE])
      for (const row of rows) {
        expect(row).toEqual({
          name: row.name,
          nameWhole: true,
          statusWhole: true,
          arrowInside: true,
          rowFits: true,
        })
      }
    })
  }
})

test.describe("Camunda 8 on a board", () => {
  test("the board: the cluster's numbers, its keys by their tail, its Zeebe diagram drawn", async ({
    page,
  }) => {
    const app = await openCockpit(page, { args: BOARD_ARGS })
    await drawn(app)
    // Its chip opens its overview (#767 C2), a button as the stub's is.
    const chips = app.getByRole("group", { name: "Engines of this board" })
    await expect(chips.getByRole("button", { name: new RegExp(`^${C8_ENGINE} `) })).toContainText(
      "Camunda 8 8.9.28 · 3 running · 1 with incident",
    )
    const counter = tile(app, "Orders in flight")
    await expect(counter.locator("[data-part=counter-value]")).toHaveText("3")
    await expect(counter.locator("[data-part=counter-entry]")).toHaveText(`${C8_ENGINE}3`)

    // A key beyond 2^53 and one of 19 digits keep their digits: whole in a cell where the instance
    // has no business key, by their tail on its copy, which every key of a partition shares not.
    const instances = tile(app, "Running instances of pulse-order")
    await expect(instances.getByRole("row")).toHaveCount(4)
    await expect(instances.getByText(LONG_ORDER_KEY, { exact: true })).toBeVisible()
    await expect(instances.getByRole("button", { name: "Copy …27388111" })).toBeVisible()

    // The Zeebe diagram, its zeebe: extensions read past: every element, its count badges.
    const diagram = tile(app, "Order fulfillment")
    await expect(diagram.getByText(`${C8_ENGINE} · v2, the latest version`)).toBeVisible()
    await expect(diagram.getByRole("img", { name: "BPMN process diagram" })).toContainText(
      "Charge payment",
    )
    // The badges of the elements' statistics: two waiting, one incident at Charge payment.
    const badges = diagram.locator(".djs-overlays")
    await expect(badges.getByText("2", { exact: true })).toBeVisible()
    await expect(badges.getByText("1", { exact: true })).toBeVisible()

    const facts = JSON.parse((await hostLog(page)).originalResult?.content?.[0]?.text ?? "{}") as {
      engines?: unknown[]
    }
    expect(facts.engines).toEqual([
      { name: HEALTHY_ENGINE, state: "ready", product: "CIB seven", running: 3, withIncident: 0 },
      { name: C8_ENGINE, state: "ready", product: "Camunda 8", running: 3, withIncident: 1 },
    ])
  })

  // A count of a Camunda 8 engine's instances without an incident opens nothing, since no list
  // shows only those: no such count or summary row opens. Its count and diagram of a process open
  // its process (#767 C4), its chip its overview (C2), as the stub's do, and so does its count
  // with incident, its incidents (below); a row of its instances or incidents opens that instance
  // (C5).
  test("a Camunda 8 engine's tiles open its process, its count with incident and its rows' instances, its chip its overview", async ({
    page,
  }) => {
    const app = await openCockpit(page, { args: BOARD_ARGS })
    await drawn(app)
    const withIncident = tile(app, "With incident on c8-orders")
    await expect(withIncident.getByRole("button", { name: /c8-orders/ })).toHaveCount(1)
    const opening = {
      "Orders in flight": 1,
      "Running instances of pulse-order": 0,
      "Open incidents": 0,
    }
    for (const [name, count] of Object.entries(opening)) {
      await expect(tile(app, name).getByRole("button", { name: /^Open\b|c8-orders/ })).toHaveCount(
        count,
      )
    }
    // A count's tile has no row that opens; its instances' and incidents' rows open the instance:
    // a name of it, a tab stop each.
    await expect(tile(app, "Orders in flight").locator("tbody tr[tabindex]")).toHaveCount(0)
    for (const name of ["Running instances of pulse-order", "Open incidents"]) {
      await expect(tile(app, name).locator("tbody tr[tabindex]").first()).toBeVisible()
    }
    await expect(
      tile(app, "Order fulfillment").getByRole("button", { name: "Open process" }),
    ).toHaveCount(1)
    expect((await callsForCamunda8(page)).map((call) => call.name)).toEqual([
      "engine_bpmn_xml_data",
    ])
    const chips = app.getByRole("group", { name: "Engines of this board" })
    await expect(chips.getByRole("button")).toHaveCount(2)
    await chips.getByRole("button", { name: new RegExp(`^${C8_ENGINE} `) }).click()
    // Its overview, under the board (N10): inline the trail, the board then the overview.
    await expect(
      app.getByRole("heading", { level: 1, name: `${C8_ENGINE} · Overview` }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(
      app.getByRole("navigation", { name: "Breadcrumb" }).locator('[aria-current="page"]'),
    ).toHaveText("Overview")
    await expect
      .poll(async () => (await callsForCamunda8(page)).map((call) => call.name))
      .toEqual(expect.arrayContaining(["engine_health_data", "engine_cockpit_overview_data"]))
    expect(await screenCalls(page)).toEqual([])
  })

  // The cockpit's incidents read a cluster (#767 C2), so its count with incident opens them, as a
  // Camunda 7 engine's does, never its overview (#671 S9).
  test("a Camunda 8 engine's count with incident opens its incidents in the cockpit", async ({
    page,
  }) => {
    const app = await openCockpit(page, { args: BOARD_ARGS })
    await drawn(app)
    await tile(app, "With incident on c8-orders")
      .getByRole("button", { name: new RegExp(`^${C8_ENGINE} `) })
      .click()
    await expect(
      app.getByRole("heading", { level: 1, name: `${C8_ENGINE} · Incidents` }),
    ).toBeVisible({ timeout: 15_000 })
    await expect(app.getByRole("button", { name: /^Order fulfillment/ }).first()).toBeVisible()
    await expect(
      app.getByRole("navigation", { name: "Breadcrumb" }).locator('[aria-current="page"]'),
    ).toHaveText("Incidents")
    await expect
      .poll(async () => (await callsForCamunda8(page)).map((call) => call.name))
      .toContain("engine_incidents_data")
    expect(await screenCalls(page)).toEqual([])
  })

  test("a Camunda 8 engine's diagram opens its process in the cockpit", async ({ page }) => {
    const app = await openCockpit(page, { args: BOARD_ARGS })
    await drawn(app)
    await tile(app, "Order fulfillment").getByRole("button", { name: "Open process" }).click()
    await expect(app.getByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeVisible({
      timeout: 15_000,
    })
    await expect
      .poll(async () => (await callsForCamunda8(page)).map((call) => call.name))
      .toEqual(expect.arrayContaining(["engine_process_incidents_data"]))
    expect(await screenCalls(page)).toEqual([])
  })

  // The chip keeps a button's one line: its name whole, its facts cut, as tall as the stub's.
  test("at 320 px a Camunda 8 engine's chip stays on one line, as tall as the stub's button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 900 })
    const app = await openCockpit(page, { args: BOARD_ARGS, width: 320 })
    await drawn(app)
    const chips = app.getByRole("group", { name: "Engines of this board" })
    const text = chips.getByRole("button", { name: new RegExp(`^${C8_ENGINE} `) })
    const button = chips.getByRole("button", { name: new RegExp(`^${HEALTHY_ENGINE} `) })
    const [textBox, buttonBox] = [await text.boundingBox(), await button.boundingBox()]
    expect(textBox?.height).toBe(buttonBox?.height)
    // The name's text sits on one line: a break at its hyphen would give it two line boxes.
    const nameLines = await text.getByText(C8_ENGINE, { exact: true }).evaluate((name) => {
      const range = document.createRange()
      range.selectNodeContents(name)
      return range.getClientRects().length
    })
    expect(nameLines).toBe(1)
  })

  test("dark: the tiles on the dark card, the Zeebe diagram's canvas in the theme (D10, point 7)", async ({
    page,
  }) => {
    const app = await openCockpit(page, { args: BOARD_ARGS, theme: "dark" })
    await drawn(app)
    const card = tile(app, "Order fulfillment")
    const dark = await app.locator("html").evaluate((html) => html.classList.contains("dark"))
    expect(dark).toBe(true)
    expect(await backgroundLuminance(card)).toBeLessThan(0.3)
    // The paper the canvas is drawn on is the dark ground, as the editors' canvas, its flows and
    // labels light on it.
    const canvas = card.getByRole("img", { name: "BPMN process diagram" })
    const paper = canvas.locator("xpath=ancestor::*[@data-slot='bpmn-canvas'][1]")
    expect(await backgroundLuminance(paper)).toBeLessThan(0.15)
    const ink = await canvas
      .locator(".djs-connection .djs-visual > path")
      .first()
      .evaluate((el) => {
        const pen = document.createElement("canvas").getContext("2d")!
        pen.fillStyle = getComputedStyle(el).stroke
        pen.fillRect(0, 0, 1, 1)
        const [r, g, b] = pen.getImageData(0, 0, 1, 1).data
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
      })
    expect(ink).toBeGreaterThan(0.95)
  })

  test("forced colours: a Camunda 8 tile keeps its edge", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" })
    const app = await openCockpit(page, { args: BOARD_ARGS })
    await drawn(app)
    const card = tile(app, "Orders in flight")
    const canvasText = await systemColour(card, "CanvasText")
    const edge = await card.evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        style: style.borderTopStyle,
        width: style.borderTopWidth,
        colour: style.borderTopColor,
      }
    })
    expect(edge).toEqual({ style: "solid", width: "1px", colour: canvasText })
  })

  for (const theme of ["light", "dark"] as const) {
    test(`axe: the board over the stub and Camunda 8 (WCAG 2.2 A/AA, ${theme})`, async ({
      page,
    }) => {
      const app = await openCockpit(page, { args: BOARD_ARGS, theme })
      await drawn(app)
      await expectAxeClean(page, `board (${theme})`)
    })
  }
})
