import { expect, test, type FrameLocator, type Page } from "@playwright/test"
import { BROKEN_ENGINE, HEALTHY_ENGINE } from "./engines.js"

/**
 * The items of #576, found by a run of the MCP Inspector, in the BUILT bundle behind the minimal
 * SEP-1865 host (see test-host/README.md): what the Inspector's frame and handshake do, each case
 * the item it holds. Show all at the Inspector's 612 px (4), no CSP report on render (6), an
 * engine that answers 503 said once and soon (7), a host that sends no tool input (3), its call
 * failed or not, and one that takes no message (2).
 */

const OVERVIEW =
  "Deployed process definitions with running instances, jobs without retries and incidents"
/** How long a count of re-executions waits after the last event (host-sim.spec.ts' OUTLAST_MS). */
const OUTLAST_MS = 3_500

interface Scenario {
  args?: Record<string, unknown>
  width?: number
  maxHeight?: number
  displayModes?: string[]
  strip?: boolean
  skipToolInput?: boolean
  noMessage?: boolean
}

async function openCockpit(page: Page, scenario: Scenario = {}): Promise<FrameLocator> {
  const base = process.env.HOST_SIM_URL
  if (!base) throw new Error("HOST_SIM_URL is unset. Run via `playwright test -c test-host`")
  const query = new URLSearchParams({
    tool: "engine_open_cockpit",
    args: JSON.stringify(scenario.args ?? { engine: HEALTHY_ENGINE }),
  })
  if (scenario.width) query.set("width", String(scenario.width))
  if (scenario.maxHeight) query.set("maxHeight", String(scenario.maxHeight))
  if (scenario.displayModes) query.set("displayModes", scenario.displayModes.join(","))
  if (scenario.strip) query.set("structuredContent", "strip")
  if (scenario.skipToolInput) query.set("toolInput", "skip")
  if (scenario.noMessage) query.set("message", "none")
  await page.goto(`${base}/?${query.toString()}`)
  return page.frameLocator("#app")
}

interface HostLog {
  delivered: "result" | "cancelled" | null
  toolCalls: { name: string; arguments: Record<string, unknown> }[]
  methods: string[]
}

const hostLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __hostLog: HostLog }).__hostLog)

/** The view frame, a sandboxed srcdoc document of its own origin. */
function viewFrame(page: Page) {
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame())
  if (!frame) throw new Error("the host rendered no view frame")
  return frame
}

test.describe("the MCP Inspector's run (#576)", () => {
  // Item 4: the Inspector's frame is 612 px wide; the list cut to fit its height. Show all where the
  // host offers fullscreen (under the toggle's 40 px bar), Show more where it does not.
  for (const [label, maxHeight, displayModes] of [
    ["Show all", 500, ["inline", "fullscreen"]],
    ["Show more", 460, undefined],
  ] as const) {
    test(`${label} stays in view at 612 px: inside its table's region, which scrolls nothing sideways`, async ({
      page,
    }) => {
      const app = await openCockpit(page, {
        width: 612,
        maxHeight,
        ...(displayModes ? { displayModes: [...displayModes] } : {}),
      })
      const region = app.getByRole("region", { name: OVERVIEW })
      const more = region.getByRole("button", { name: label })
      await expect(more).toBeVisible({ timeout: 15_000 })
      const [button, box] = [await more.boundingBox(), await region.boundingBox()]
      if (!button || !box) throw new Error(`${label} or its region has no box`)
      expect(button.x).toBeGreaterThanOrEqual(box.x)
      expect(button.x + button.width).toBeLessThanOrEqual(box.x + box.width)
      expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    })
  }

  // Item 6: zod probes `new Function` once unless its JIT is off; the frame's CSP refuses eval.
  test("a render raises no CSP violation: nothing asks to evaluate a string", async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = []
      ;(window as unknown as { __cspViolations: string[] }).__cspViolations = seen
      document.addEventListener("securitypolicyviolation", (event) => {
        seen.push(`${event.effectiveDirective} ${event.blockedURI}`)
      })
    })
    const app = await openCockpit(page)
    await expect(app.getByRole("table", { name: OVERVIEW })).toBeVisible({ timeout: 15_000 })
    const frame = viewFrame(page)
    const violations = () =>
      frame.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations)
    expect(await violations()).toEqual([])
    // The listener hears an eval the CSP refuses, so the empty list measured something: a script
    // of the document's own (inline, which the CSP lets run) asks a task later, outside the test's
    // own evaluation, which DevTools lets past the CSP.
    await frame.evaluate(() => {
      const probe = document.createElement("script")
      probe.textContent = 'setTimeout(() => { try { new Function("") } catch { /* refused */ } })'
      document.head.append(probe)
    })
    await expect.poll(violations).toEqual(["script-src eval"])
  })

  // Item 7: TanStack's three retries (1, 2 and 4 s) kept an engine that is down loading for 8 s;
  // one retry after a second says it within two.
  test("an engine that answers 503 is said once, soon after the switch", async ({ page }) => {
    const app = await openCockpit(page)
    const select = app.getByRole("combobox", { name: "Selected engine" })
    await expect(select).toHaveValue(HEALTHY_ENGINE, { timeout: 15_000 })
    await expect(app.getByRole("table", { name: OVERVIEW })).toBeVisible()
    const down = app.getByText(`Engine ${BROKEN_ENGINE} is unreachable (HTTP 503)`)
    const started = Date.now()
    await select.selectOption(BROKEN_ENGINE)
    await expect(down).toBeVisible({ timeout: 15_000 })
    expect(Date.now() - started).toBeLessThan(3_500)
    await page.waitForTimeout(OUTLAST_MS)
    await expect(down).toHaveCount(1)
  })

  // Item 3: the Inspector's deep link sends no tool input, and claude.ai strips the result.
  test("without the call's arguments the view never re-runs its tool with {}: it says why", async ({
    page,
  }) => {
    const app = await openCockpit(page, {
      args: { engine: HEALTHY_ENGINE, view: "jobs" },
      strip: true,
      skipToolInput: true,
    })
    await expect(app.getByRole("heading", { level: 1 })).toHaveText(
      "This view couldn't be loaded",
      { timeout: 15_000 },
    )
    await expect(
      app.getByText(
        "The chat didn't pass on what this view shows, so it can't load it itself. Ask in the chat to open it again.",
      ),
    ).toBeVisible()
    await page.waitForTimeout(OUTLAST_MS)
    const log = await hostLog(page)
    expect(log.delivered).toBe("result")
    expect(log.toolCalls.filter((call) => call.name === "engine_open_cockpit")).toEqual([])
    // Not the engine picker `{}` opens.
    await expect(app.getByText("Pick one to work with")).toHaveCount(0)
  })

  // Item 3, its call failed: a Try again that could not run swapped the engine's words for a note.
  test("without the call's arguments a failed call keeps its words and offers no Try again", async ({
    page,
  }) => {
    const app = await openCockpit(page, {
      args: { engine: BROKEN_ENGINE, view: "jobs" },
      skipToolInput: true,
    })
    await expect(app.getByRole("heading", { level: 1 })).toHaveText(
      `Engine ${BROKEN_ENGINE} is unreachable (HTTP 503)`,
      { timeout: 15_000 },
    )
    await expect(app.getByText("Details", { exact: true })).toBeVisible()
    await expect(
      app.getByText(
        "The chat didn't pass on what this view shows, so it can't load it itself. Ask in the chat to open it again.",
      ),
    ).toBeVisible()
    await expect(app.getByRole("button", { name: "Try again" })).toHaveCount(0)
    await page.waitForTimeout(OUTLAST_MS)
    const log = await hostLog(page)
    expect(log.toolCalls.filter((call) => call.name === "engine_open_cockpit")).toEqual([])
  })

  // Item 2: the Inspector advertises no `message`, so a hand-off posted nothing.
  test("a host that takes no message gets hand-offs that copy their prompt, none that post", async ({
    page,
  }) => {
    const app = await openCockpit(page, {
      args: { engine: HEALTHY_ENGINE, view: "jobs" },
      noMessage: true,
    })
    const copies = app.getByRole("button", { name: /^Copy prompt: .+ in chat$/ })
    await expect(copies.first()).toBeVisible({ timeout: 15_000 })
    await expect(app.getByRole("button", { name: /in chat$/ })).toHaveCount(await copies.count())
    await copies.first().click()
    await page.waitForTimeout(500)
    expect((await hostLog(page)).methods).not.toContain("ui/message")
  })
})
