import { expect, test, type Page } from "@playwright/test"
import { KIT_VIEW_HOST_ENV, KIT_VIEW_READ, KIT_VIEW_TOOL } from "./engines.js"

/**
 * A view of a server that is not Pulse's, on the kit (docs/kit/views.md): the document
 * kit-view-document.ts builds from an entry that calls `mountView`, served as built by the plain
 * server of plain-server.ts, behind the minimal SEP-1865 host (see test-host/README.md). No
 * composition root, no prelude, no view config and no font route: `mountView` runs on what any
 * MCP server can serve, the view's data arrives as `data`, and its read reaches that server
 * through the host.
 */

interface HostLog {
  toolCalls: { name: string; arguments: Record<string, unknown> }[]
  errors: string[]
}

/** The view under test, opened on the "ops" desk, and the console errors it logs. */
async function openKitView(page: Page, scenario: Record<string, string> = {}) {
  const errors: string[] = []
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text())
  })
  page.on("pageerror", (err) => errors.push(err.message))
  const base = process.env[KIT_VIEW_HOST_ENV]
  if (!base)
    throw new Error(`${KIT_VIEW_HOST_ENV} is unset. Run via \`playwright test -c test-host\``)
  const query = new URLSearchParams({
    tool: KIT_VIEW_TOOL,
    args: JSON.stringify({ desk: "ops" }),
    ...scenario,
  })
  await page.goto(`${base}/?${query.toString()}`)
  return { app: page.frameLocator("#app"), errors }
}

const hostLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __hostLog: HostLog }).__hostLog)

test("mountView renders a view of a server that is not Pulse's, without the boot's document", async ({
  page,
}) => {
  const { app, errors } = await openKitView(page)

  await expect(app.getByRole("heading", { name: "Tickets of ops" })).toBeVisible({
    timeout: 15_000,
  })
  const table = app.getByRole("table", { name: "Tickets opened per day" })
  // A day the server does not know is unknown in the chart's table, never a 0.
  await expect(table.getByRole("row")).toHaveText([/Day/, /4$/, /count unknown/, /7$/])

  const frame = await app.locator("html").evaluate(() => ({
    prelude: "__pulseView" in globalThis,
    config: "__pulseViewConfig" in globalThis,
    csp: document.head.firstElementChild?.getAttribute("content") ?? "",
  }))
  expect(frame).toMatchObject({ prelude: false, config: false })
  expect(frame.csp).toContain("connect-src 'none'")
  // The seeded read sends nothing: the view tool's data is the read's first answer.
  expect((await hostLog(page)).toolCalls).toEqual([])

  await app.getByRole("button", { name: "Refresh" }).click()
  await expect(table.getByRole("row").last()).toHaveText(/8$/)
  const log = await hostLog(page)
  expect(log.toolCalls).toEqual([{ name: KIT_VIEW_READ, arguments: { desk: "ops" } }])
  expect(log.errors).toEqual([])
  expect(errors).toEqual([])
})

test("a host that strips structuredContent gets the view's tool run again by the name mountView names", async ({
  page,
}) => {
  const { app, errors } = await openKitView(page, { structuredContent: "strip" })

  await expect(app.getByRole("heading", { name: "Tickets of ops" })).toBeVisible({
    timeout: 15_000,
  })
  const log = await hostLog(page)
  expect(log.toolCalls).toEqual([{ name: KIT_VIEW_TOOL, arguments: { desk: "ops" } }])
  expect(log.errors).toEqual([])
  expect(errors).toEqual([])
})
