import AxeBuilder from "@axe-core/playwright"
import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test"
import { c8Requests } from "./c8-engine.js"
import {
  C8_CONTROL_ENV,
  C8_ENGINE,
  C8_UNBOARDED_ENGINE,
  CAMUNDA8_HOST_ENV,
  ORDERS_BOARD,
} from "./engines.js"

/**
 * What the Camunda 8 scenarios of the built bundle share (camunda8.spec.ts,
 * camunda8-cockpit.spec.ts, camunda8-process-tasks.spec.ts): the host page of the Camunda 8
 * deployment (global-setup.ts) opened on `engine_open_cockpit`, its process from its overview, its
 * log of tool calls, what the loopback cluster was asked, the landmarks they find and the checks
 * of axe, forced colours and the dark ground. Kept free of the server graph, as the specs are.
 */

export interface Scenario {
  args?: Record<string, unknown>
  theme?: "light" | "dark"
  locale?: string
  width?: number
}

export interface HostLog {
  originalResult: { content?: { type: string; text?: string }[] } | null
  toolCalls: { name: string; arguments: Record<string, unknown> }[]
  /** Every other method the view sent, in order (a hand-off's `ui/message`). */
  methods: string[]
}

export const BOARD_ARGS = { view: "board", board: ORDERS_BOARD }
export const TITLE = "Order operations"

function envOf(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is unset. Run via \`playwright test -c test-host\``)
  return value
}

export async function openCockpit(page: Page, scenario: Scenario = {}): Promise<FrameLocator> {
  const query = new URLSearchParams({
    tool: "engine_open_cockpit",
    args: JSON.stringify(scenario.args ?? {}),
    structuredContent: "keep",
    resultDelayMs: "0",
    theme: scenario.theme ?? "light",
    locale: scenario.locale ?? "en-US",
    width: String(scenario.width ?? 960),
    maxHeight: "2000",
  })
  await page.goto(`${envOf(CAMUNDA8_HOST_ENV)}/?${query.toString()}`)
  return page.frameLocator("#app")
}

export async function hostLog(page: Page): Promise<HostLog> {
  return await page.evaluate(() => (window as unknown as { __hostLog: HostLog }).__hostLog)
}

/** What the cluster was asked since the last forget; `forget` clears it. */
export const asked = (forget = false) => c8Requests(envOf(C8_CONTROL_ENV), forget)

/** The calls of the web app's screen feeds, which a chat never makes: they show an engine whole. */
export async function screenCalls(page: Page) {
  return (await hostLog(page)).toolCalls.filter((call) => call.name.startsWith("engine_screen_"))
}

/** The tool calls the view made for a Camunda 8 engine. */
export async function callsForCamunda8(page: Page) {
  const named = [C8_ENGINE, C8_UNBOARDED_ENGINE]
  return (await hostLog(page)).toolCalls.filter((call) =>
    named.includes(String(call.arguments.engine)),
  )
}

/** The cluster's overview from its landing row, then the process its processes' row opens. */
export async function processOf(page: Page, engine: string, scenario: Scenario = {}) {
  const app = await openCockpit(page, scenario)
  await engineRow(app, new RegExp(`^${engine} , `)).click()
  // The process's row, by its name in either language: "Process", "Prozess".
  await app.getByRole("row", { name: /^(Process|Prozess) Order fulfillment/ }).click()
  await expect(app.getByRole("heading", { level: 1, name: /Order fulfillment/ })).toBeVisible({
    timeout: 15_000,
  })
  return app
}

export const landing = (app: FrameLocator) =>
  app.getByRole("heading", { level: 1, name: "Operations Cockpit" })
export const engineRow = (app: FrameLocator, name: string | RegExp) =>
  app.getByRole("region", { name: "Engines" }).getByRole("button", { name })
export const gate = (app: FrameLocator, engine: string) =>
  app.getByRole("heading", { level: 1, name: `${engine} is a Camunda 8 engine` })
export const boardHeading = (app: FrameLocator) =>
  app.getByRole("heading", { level: 1, name: TITLE })
export const tile = (app: FrameLocator, name: string) => app.getByRole("region", { name })
export const trail = (app: FrameLocator) => app.getByRole("navigation", { name: "Breadcrumb" })

/** The board has drawn: its title, and the Zeebe diagram on the canvas. */
export async function drawn(app: FrameLocator): Promise<void> {
  await expect(boardHeading(app)).toBeVisible({ timeout: 15_000 })
  await expect(app.locator(".djs-container svg").first()).toBeVisible({ timeout: 15_000 })
}

export async function expectAxeClean(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .include("#app")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
    .analyze()
  const violations = results.violations.map((v) => ({
    id: v.id,
    nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5),
  }))
  expect(violations, label).toEqual([])
}

/** The colour a system colour keyword computes to in the view's frame. */
export async function systemColour(locator: Locator, name: string): Promise<string> {
  return await locator.evaluate((_el, keyword) => {
    const probe = document.createElement("i")
    probe.style.color = keyword
    document.body.append(probe)
    const value = getComputedStyle(probe).color
    probe.remove()
    return value
  }, name)
}

/** Relative luminance (0 = black, 1 = white) of an element's computed background. */
export async function backgroundLuminance(locator: Locator): Promise<number> {
  return await locator.evaluate((el) => {
    // A canvas normalizes any CSS colour syntax (color(srgb …), oklch …) to sRGB bytes.
    const ctx = document.createElement("canvas").getContext("2d")!
    ctx.fillStyle = getComputedStyle(el).backgroundColor
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  })
}
