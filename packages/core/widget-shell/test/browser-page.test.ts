import { readFileSync } from "node:fs"
import { chromium } from "playwright"
import { describe, expect, it } from "vitest"
import { BUNDLE } from "../scripts/browser-bundle.mjs"
import {
  callsOf,
  DARK,
  FIRST,
  LIGHT,
  looks,
  NPM,
  open,
  REFRESHED,
  runtimeVersion,
  setUpArtifactPages,
  STATS,
  strokesOf,
  STYLESHEET_MODULE,
  type Stubbed,
  textOf,
  tilesPage,
  TIMEOUT,
} from "./browser-page.test-support.js"

/**
 * A page without a build over the browser bundle, as a Claude artifact runs one, in a chat's frame
 * or a published artifact's (the bench: browser-page.test-support.ts). The README's example ("Use
 * in a page without a build") runs as it stands; a page of the suite's own adds what the example
 * does not show: two sections on one read and a second connector.
 */

const ENGINE_DOWN = "[503 ServiceUnavailable] The engine did not answer. (engine prod-a)"

setUpArtifactPages(chromium)

/**
 * The README's example ("Use in a page without a build") as the page's content, its modules from
 * the CDN's stand-in at this release's version: the example the README shows is one that runs.
 */
function readmeExample(): string {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8")
  const section = readme.slice(readme.indexOf("## Use in a page without a build"))
  const example = /```html\n([\s\S]*?)```/.exec(section)?.[1] ?? ""
  const jsdelivr = "https://cdn.jsdelivr.net/npm/"
  expect(example).toContain(
    `${jsdelivr}@miragon/pulse-widget-shell@<version>/dist/browser/${BUNDLE}`,
  )
  expect(example).toContain(
    `import "${jsdelivr}@miragon/pulse-ui@<version>/dist/browser/${STYLESHEET_MODULE}"`,
  )
  return example.replaceAll(jsdelivr, NPM).replaceAll("@<version>", `@${runtimeVersion()}`)
}

/**
 * The suite's own page: two sections on one read of Pulse behind its gate, and a section that
 * reads a second connector, outside that gate.
 */
const twoConnectors = () =>
  tilesPage({
    pulse: `h(Tile, { name: "Running", readKey: ["stats", "orders"], read: stats, value: (data) => data.now.running }),
      h(Tile, { name: "Still running", readKey: ["stats", "orders"], read: stats, value: (data) => data.now.running })`,
    other: `h(Tile, { name: "Accounts", readKey: ["accounts"], read: accounts, value: (data) => data.accounts })`,
  })

describe("a page without a build in a Claude artifact", () => {
  it.each(["chat", "published"] as const)(
    "renders the README's example in a %s artifact's frame: one call on Pulse, claude.ai's theme followed and never written, Refresh past the runtime's cache",
    TIMEOUT,
    async (frameKind) => {
      const page = await open({
        content: readmeExample(),
        theme: "light",
        os: "dark",
        runtime: {},
        frame: frameKind,
      })
      try {
        const { frame } = page
        await frame.getByText("1,284", { exact: true }).waitFor()
        expect(await callsOf(frame)).toEqual([
          { server: "Pulse", tool: "engine_process_stats", args: STATS, options: FIRST },
        ])
        await frame.locator('[data-slot="freshness-stamp"]').waitFor()
        // claude.ai's light stays on a dark OS, and the page wrote no theme onto the root.
        expect(await looks(frame)).toEqual({
          ...LIGHT,
          size: "13px",
          theme: "light",
          dark: false,
          scheme: "",
          writes: [],
        })
        await page.shot(`readme-example-${frameKind}-light`)

        await frame.getByRole("button", { name: "Refresh" }).click()
        await expect.poll(async () => (await callsOf(frame)).length).toBe(2)
        expect((await callsOf(frame))[1]).toEqual({
          server: "Pulse",
          tool: "engine_process_stats",
          args: STATS,
          options: REFRESHED,
        })

        // claude.ai switches to dark: the stylesheet follows its attribute.
        await frame.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"))
        await expect.poll(async () => (await looks(frame)).background).toBe(DARK.background)
        await page.shot(`readme-example-${frameKind}-dark`)
        expect(page.problems).toEqual([])
      } finally {
        await page.close()
      }
    },
  )

  it(
    "says a refused sign-in once, naming Pulse and claude.ai's place, and reads again on Try again",
    TIMEOUT,
    async () => {
      const page = await open({
        content: readmeExample(),
        os: "light",
        runtime: { refuse: { Pulse: "needs_reauth" } },
      })
      try {
        const { frame } = page
        await frame.getByRole("heading", { level: 2 }).waitFor()
        expect(await frame.getByRole("heading", { level: 2 }).allInnerTexts()).toEqual([
          "Your sign-in to Pulse has expired",
        ])
        expect(await textOf(frame)).toContain(
          "Reconnect to Pulse at claude.ai/customize/connectors, then try again.",
        )
        expect(await frame.locator('[data-slot="section-state"]').count()).toBe(0)
        expect(await frame.locator('[data-slot="freshness-stamp"]').count()).toBe(0)
        expect(await callsOf(frame)).toHaveLength(1)
        // The kit's glyph in pulse-ui.js sets no stroke of its own: the view root's provider in
        // claude-artifact.js sets the kit's (ICON_STROKE) on the one context they share.
        expect(await strokesOf(frame, "button svg.lucide")).toEqual(["2.5"])
        await page.shot("needs-reauth")

        await frame.evaluate(() => {
          const { behaviour } = (window as unknown as Stubbed).stub
          ;(behaviour as { refuse?: object }).refuse = {}
        })
        await frame.getByRole("button", { name: "Try again" }).click()
        await frame.getByText("1,284", { exact: true }).waitFor()
        expect((await callsOf(frame)).at(-1)?.options).toEqual(REFRESHED)
        expect(page.problems).toEqual([])
      } finally {
        await page.close()
      }
    },
  )

  it(
    "outside an artifact, in German on a dark OS: one state that Pulse is not connected, and no theme written",
    TIMEOUT,
    async () => {
      const page = await open({ content: readmeExample(), os: "dark", locale: "de-DE" })
      try {
        const { frame } = page
        await frame.getByRole("heading", { level: 2 }).waitFor()
        expect(await frame.getByRole("heading", { level: 2 }).allInnerTexts()).toEqual([
          "Diese Seite ist nicht mit Pulse verbunden",
        ])
        expect(await textOf(frame)).toContain(
          "Richte Pulse unter claude.ai/customize/connectors ein und versuch es dann noch mal.",
        )
        // No attribute on the root (claude.ai's "system"): the stylesheet follows the OS.
        expect(await looks(frame)).toEqual({
          ...DARK,
          size: "13px",
          theme: null,
          dark: false,
          scheme: "",
          writes: [],
        })
        await page.shot("not-connected-de")
        expect(page.problems).toEqual([])
      } finally {
        await page.close()
      }
    },
  )

  it(
    "reads two sections of one key in one call, and a second connector by its name, whose refusal stays in its section",
    TIMEOUT,
    async () => {
      const page = await open({
        content: twoConnectors(),
        os: "light",
        runtime: { refuse: { "Acme CRM": "server_not_connected" } },
      })
      try {
        const { frame } = page
        await frame.locator('[data-tile="Still running"]').waitFor()
        await frame.getByText("This page isn't connected to Acme CRM").waitFor()
        const calls = await callsOf(frame)
        expect(calls.map(({ server, tool }) => `${server} ${tool}`).sort()).toEqual([
          "Acme CRM crm_count_accounts",
          "Pulse engine_process_stats",
        ])
        expect(calls.find(({ server }) => server === "Acme CRM")?.args).toEqual({})
        expect(await frame.locator("[data-tile]").allInnerTexts()).toEqual(["1,284", "1,284"])
        // A page's own icon from lucide.js takes the view root's stroke too, as the kit's do.
        expect(await strokesOf(frame, '[data-slot="page-icon"]')).toEqual(["2.5"])
        expect(await strokesOf(frame, "button svg.lucide")).toEqual(["2.5"])
        expect(await textOf(frame)).toContain(
          "Set up Acme CRM at claude.ai/customize/connectors, then try again.",
        )
        const accounts = frame.getByRole("region", { name: "Accounts" })
        expect(
          await accounts.locator('[data-slot="section-state"]').getAttribute("data-state"),
        ).toBe("error")
        expect(await textOf(frame)).not.toContain("Pulse")
        await page.shot("two-connectors")
        expect(page.problems).toEqual([])
      } finally {
        await page.close()
      }
    },
  )

  it(
    "words a server's error once, the raw text under Details, the second section of its read the same reason, after the section's retries alone",
    TIMEOUT,
    async () => {
      const page = await open({
        content: twoConnectors(),
        os: "light",
        runtime: { toolError: { Pulse: ENGINE_DOWN } },
      })
      try {
        const { frame } = page
        await frame
          .getByText("Not read, for the same reason as above.")
          .waitFor({ timeout: 30_000 })
        await frame.locator('[data-tile="Accounts"]').waitFor()
        const text = await textOf(frame)
        expect(text).toContain("Engine prod-a is unreachable (HTTP 503)")
        expect(text).toContain(
          "Try again in a moment. If it stays unreachable, ask whoever runs the server.",
        )
        expect(text).not.toContain(ENGINE_DOWN)
        await frame.getByText("Details").first().click()
        expect(await textOf(frame)).toContain(ENGINE_DOWN)
        // The first read and the section's one retry of an engine that is down (#576), each one
        // call: none retried inside.
        const stats = (await callsOf(frame)).filter(({ tool }) => tool === "engine_process_stats")
        expect(stats).toHaveLength(2)
        await page.shot("server-error")
        expect(page.problems).toEqual([])
      } finally {
        await page.close()
      }
    },
  )
})
