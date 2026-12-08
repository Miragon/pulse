import { expect, test, type Locator, type Page } from "@playwright/test"
import { CHAIN_ENGINE } from "../engines.js"
import { expectNoAxeFinding, originOf, rendered, signIn } from "./web-sim.js"

/**
 * The filter bar of the process screen's instance list (#696 F8, F9, #838) on `chain`. At 320 px,
 * in German, light and dark, Tab walks its controls in the order they show (the scopes, the
 * element's chip, the search, the variable filter, the legend at the end of the last row), never
 * back up a line, and nothing scrolls sideways; at 428 px, with only a scope, mouse and touch, the
 * scopes keep one line. At 900 px and at 1400 px (the list 1126 px wide beside the navigation), a
 * wide bar, the legend stands at the end of the first row, level with the scopes and against the
 * gutter, and the filters wrap before it: what does not fit moves to a further row that holds
 * filters only, so no control covers another and Tab walks them as they show, the legend last. A
 * filter whose read fails keeps the bar and the focus in the field the reader typed in, its counts
 * unknown, and says the failure in the list's place with Try again, which reads it again. Axe finds
 * nothing on either.
 */

const ORDER = `/app/engines/${CHAIN_ENGINE}/processes/pulse-order`
const INSTANCES_FEED = "engine_screen_instances_data"

/** Where the scenario's screenshots go for a look by eye (the bar wrapped at 320 px). */
const SHOTS = process.env.WEB_SIM_SHOTS

const bar = (page: Page) => page.locator("[data-part=filter-bar]")

/** Each stop of the tab order in the bar from its first control on: its name and its box. */
async function tabStops(page: Page, first: Locator) {
  await first.focus()
  const stops: { name: string; box: { x: number; y: number; width: number; height: number } }[] = []
  for (let step = 0; step < 16; step++) {
    const stop = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null
      if (!active?.closest("[data-part=filter-bar]")) return null
      const { x, y, width, height } = active.getBoundingClientRect()
      const name = active.getAttribute("aria-label") ?? active.textContent ?? ""
      return { name, box: { x, y, width, height } }
    })
    if (stop === null) break
    stops.push(stop)
    await page.keyboard.press("Tab")
  }
  return stops
}

/** The pairs of stops whose boxes cover each other: one control drawn over another. */
function overlapping(stops: Awaited<ReturnType<typeof tabStops>>): string[] {
  return stops.flatMap(({ name, box }, at) =>
    stops
      .slice(at + 1)
      .filter(
        ({ box: other }) =>
          box.x < other.x + other.width &&
          other.x < box.x + box.width &&
          box.y < other.y + other.height &&
          other.y < box.y + box.height,
      )
      .map((other) => `${name} / ${other.name}`),
  )
}

/**
 * The stops that show before the one Tab reached before them: above its line, or left of it. The
 * last stop may stand above it when it lies right of every earlier stop: the legend's column at
 * the end of a wide bar's first row, read after the filters that wrap before it.
 */
function outOfReadingOrder(stops: Awaited<ReturnType<typeof tabStops>>): string[] {
  return stops.slice(1).flatMap(({ name, box }, at) => {
    const before = stops[at].box
    const endColumn =
      at === stops.length - 2 &&
      stops.slice(0, at + 1).every(({ box: earlier }) => box.x >= earlier.x + earlier.width)
    const above = box.y + box.height <= before.y && !endColumn
    const sameLine = box.y < before.y + before.height && box.y + box.height > before.y
    return above || (sameLine && box.x < before.x) ? [name] : []
  })
}

/**
 * Where the legend stands: its top against the first segment's (`level`) and its right edge in
 * from the gutter, where the bar's last control ends (`inset`).
 */
async function legendPlace(page: Page, legend: string) {
  const segment = await bar(page).getByRole("radio").first().boundingBox()
  const button = await bar(page).getByRole("button", { name: legend }).boundingBox()
  const end = await bar(page)
    .locator("[data-slot=toolbar] > div")
    .evaluate(
      (inset) =>
        inset.getBoundingClientRect().right -
        Number.parseFloat(getComputedStyle(inset).paddingRight),
    )
  return { level: button!.y - segment!.y, inset: end - button!.x - button!.width, button: button! }
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`the instance list's filter bar at 320 px, in German and ${colorScheme}`, () => {
    test.use({ locale: "de-DE", colorScheme, viewport: { width: 320, height: 800 } })

    test("Tab walks its controls in the order they show, and axe finds nothing", async ({
      page,
    }) => {
      await signIn(page, `${ORDER}?version=1&scope=all&element=Activity_ChargePayment`, {
        deployment: "chain",
      })
      const scopes = bar(page).getByRole("radiogroup", { name: "Instanzen zeigen" })
      await expect(scopes).toBeVisible({ timeout: 15_000 })
      await rendered(page)
      if (SHOTS !== undefined)
        await bar(page)
          .locator("[data-slot=toolbar]")
          .screenshot({ path: `${SHOTS}/filter-bar-de-320-${colorScheme}.png` })

      const stops = await tabStops(page, scopes.getByRole("radio", { checked: true }))

      expect(stops.map(({ name }) => name).slice(1)).toEqual([
        "Elementfilter entfernen",
        "Nach Geschäftsschlüssel suchen",
        "Nach Variablen filtern",
        "Legende",
      ])
      const scopesBox = await scopes.boundingBox()
      const { button, inset } = await legendPlace(page, "Legende")

      expect(outOfReadingOrder(stops)).toEqual([])
      expect(overlapping(stops)).toEqual([])
      expect(button.y).toBeGreaterThanOrEqual(scopesBox!.y + scopesBox!.height)
      expect(inset).toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      )
      await expectNoAxeFinding(page)
    })
  })
}

for (const hasTouch of [false, true]) {
  test.describe(`the instance list's filter bar at 428 px with only a scope, in German${hasTouch ? " on touch" : ""}`, () => {
    test.use({ locale: "de-DE", hasTouch, viewport: { width: 428, height: 800 } })

    test("keeps the scopes on one line, the legend at the end of the row under them", async ({
      page,
    }) => {
      await signIn(page, `${ORDER}?version=1&scope=all`, { deployment: "chain" })
      const scopes = bar(page).getByRole("radiogroup", { name: "Instanzen zeigen" })
      await expect(scopes).toBeVisible({ timeout: 15_000 })
      await rendered(page)

      // The segments' widths are Geist's: a fallback font would set the line elsewhere.
      const tops = await scopes.getByRole("radio").evaluateAll(async (radios) => {
        await document.fonts.ready
        return radios.map((radio) => radio.getBoundingClientRect().top)
      })
      const scopesBox = await scopes.boundingBox()
      const { button, inset } = await legendPlace(page, "Legende")

      expect(tops).toHaveLength(4)
      expect(new Set(tops).size).toBe(1)
      expect(button.y).toBeGreaterThanOrEqual(scopesBox!.y + scopesBox!.height)
      expect(inset).toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        428,
      )
    })
  })
}

/** A filter with every part the bar shows: the element, a business key, two variable conditions. */
const CROWDED = `${ORDER}?version=1&scope=all&element=Activity_ChargePayment&key=ORD-1002&var=amount~greaterThan~100&var=region~equals~north`

test.describe("the instance list's filter bar at 900 px with every part of a filter set", () => {
  test.use({ viewport: { width: 900, height: 800 } })

  test("wraps what does not fit, so no control covers another and Tab walks them as they show", async ({
    page,
  }) => {
    await signIn(page, `${ORDER}?version=1`, { deployment: "chain" })
    await page.goto(`${originOf("chain")}${CROWDED}`)
    const scopes = bar(page).getByRole("radiogroup", { name: "Show instances" })
    await expect(scopes).toBeVisible({ timeout: 15_000 })
    await expect(bar(page).getByRole("button", { name: /^Edit condition region/ })).toBeVisible()
    await rendered(page)
    if (SHOTS !== undefined)
      await bar(page)
        .locator("[data-slot=toolbar]")
        .screenshot({ path: `${SHOTS}/filter-bar-en-900.png` })

    const stops = await tabStops(page, scopes.getByRole("radio", { checked: true }))

    expect(stops.map(({ name }) => name).slice(1)).toEqual([
      "Clear element filter",
      "Search by business key",
      "Clear search",
      "Filter by variables, 2 conditions",
      "Edit condition amount > 100",
      "Remove condition amount > 100",
      'Edit condition region = "north"',
      'Remove condition region = "north"',
      "Legend",
    ])
    expect(overlapping(stops)).toEqual([])
    expect(outOfReadingOrder(stops)).toEqual([])
    const { level, inset } = await legendPlace(page, "Legend")
    expect([level, inset]).toEqual([0, 0])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(900)
    await expectNoAxeFinding(page)
  })
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`the instance list's filter bar at 1400 px with every part of a filter set, in German and ${colorScheme}`, () => {
    test.use({ locale: "de-DE", colorScheme, viewport: { width: 1400, height: 800 } })

    test("keeps the legend at the end of the first row, a further row holding filters only", async ({
      page,
    }) => {
      await signIn(page, `${ORDER}?version=1`, { deployment: "chain" })
      await page.goto(`${originOf("chain")}${CROWDED}`)
      const scopes = bar(page).getByRole("radiogroup", { name: "Instanzen zeigen" })
      await expect(scopes).toBeVisible({ timeout: 15_000 })
      await expect(
        bar(page).getByRole("button", { name: /^Bedingung region .* bearbeiten$/ }),
      ).toBeVisible()
      await rendered(page)
      if (SHOTS !== undefined)
        await bar(page)
          .locator("[data-slot=toolbar]")
          .screenshot({ path: `${SHOTS}/filter-bar-de-1400-${colorScheme}.png` })

      const list = await bar(page).locator("[data-slot=toolbar]").boundingBox()
      const segments = await scopes.boundingBox()
      const stops = await tabStops(page, scopes.getByRole("radio", { checked: true }))
      const { level, inset, button } = await legendPlace(page, "Legende")
      const further = stops.filter(({ box }) => box.y >= segments!.y + segments!.height)

      expect(list!.width).toBe(1126)
      expect([level, inset]).toEqual([0, 0])
      expect(stops.map(({ name }) => name).slice(1)).toEqual([
        "Elementfilter entfernen",
        "Nach Geschäftsschlüssel suchen",
        "Suche leeren",
        "Nach Variablen filtern, 2 Bedingungen",
        "Bedingung amount > 100 bearbeiten",
        "Bedingung amount > 100 entfernen",
        'Bedingung region = "north" bearbeiten',
        'Bedingung region = "north" entfernen',
        "Legende",
      ])
      expect(further.map(({ name }) => name)).toEqual([
        'Bedingung region = "north" bearbeiten',
        'Bedingung region = "north" entfernen',
      ])
      expect(stops.slice(0, -1).filter(({ box }) => box.x + box.width > button.x)).toEqual([])
      expect(overlapping(stops)).toEqual([])
      expect(outOfReadingOrder(stops)).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        1400,
      )
      await expectNoAxeFinding(page)
    })
  })
}

test.describe("the instance list where the read of a filter fails", () => {
  test("keeps the bar and the focus in the search, the failure in the list's place with Try again", async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await signIn(page, `${ORDER}?version=1&scope=all`, { deployment: "chain" })
    const search = bar(page).getByRole("searchbox", { name: "Search by business key" })
    await expect(search).toBeVisible({ timeout: 15_000 })
    await expect(bar(page).getByRole("radio", { name: /^All 3/ })).toBeVisible()
    let failing = true
    await page.route("**/app/api/call", async (route) => {
      const call = route.request().postDataJSON() as { name: string; arguments?: object }
      const key = (call.arguments as { businessKey?: string } | undefined)?.businessKey
      if (failing && call.name === INSTANCES_FEED && key === "ORD-1003") {
        await route.fulfill({ status: 502, json: { message: "bad gateway" } })
      } else {
        await route.continue()
      }
    })

    await search.fill("ORD-1003")
    await search.press("Enter")

    // TanStack's three retries, a second, two and four apart, then the failure in the list's place.
    const failed = page.getByRole("region", { name: "Instance list" }).getByRole("alert")
    await expect(failed).toContainText("The data source is unreachable (HTTP 502)", {
      timeout: 20_000,
    })
    await expect(search).toBeFocused()
    await expect(search).toHaveValue("ORD-1003")
    await expect(bar(page).getByRole("radio", { name: /^All count unknown$/ })).toBeVisible()
    await expect(page.getByRole("table", { name: "Instances" })).toHaveCount(0)
    await rendered(page)
    await expectNoAxeFinding(page)

    failing = false
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(failed).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByRole("table", { name: "Instances" })).toBeVisible()
    await expect(bar(page).getByRole("radio", { name: /^All 1/ })).toBeVisible()
    await expect(page.getByRole("table", { name: "Instances" }).locator("tbody > tr")).toHaveText([
      /ORD-1003/,
    ])
    await page.unroute("**/app/api/call")
  })
})
