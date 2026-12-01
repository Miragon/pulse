import { chromium } from "playwright"
import { describe, expect, it } from "vitest"
import {
  callsOf,
  open,
  setUpArtifactPages,
  textOf,
  tilesPage,
  TIMEOUT,
} from "./browser-page.test-support.js"

/**
 * A section whose content throws on its read's answer, on a page without a build in a Claude
 * artifact (the bench: browser-page.test-support.ts): the section fails alone, worded as an
 * answer the page did not expect of the connector its read called (the page's own, Pulse), in the
 * artifact's words and the viewer's language, the thrown text only under Details and no Try
 * again, while the section beside it on the same read and the second connector's show their
 * figures, and no call runs again.
 */

setUpArtifactPages(chromium)

/** What Chromium throws on `data.now.waiting.count` for an answer whose `now` has no `waiting`. */
const THROWN = "Cannot read properties of undefined (reading 'count')"

/** Two sections on one read of Pulse, one of which reads a field the answer lacks, and the CRM's. */
const oddPage = () =>
  tilesPage({
    pulse: `h(Tile, { name: "Running", readKey: ["stats", "orders"], read: stats, value: (data) => data.now.running }),
      h(Tile, { name: "Waiting", readKey: ["stats", "orders"], read: stats, value: (data) => data.now.waiting.count })`,
    other: `h(Tile, { name: "Accounts", readKey: ["accounts"], read: accounts, value: (data) => data.accounts })`,
  })

describe("a section whose content throws on its answer, in a Claude artifact", () => {
  it.each([
    {
      locale: "en-US",
      os: "light",
      frame: "published",
      title: "Pulse sent an unexpected answer",
      hint: "Whoever published the page can fix it.",
      retry: "Try again",
      figures: ["1,284", "42"],
    },
    {
      locale: "de-DE",
      os: "dark",
      frame: "chat",
      title: "Pulse hat eine unerwartete Antwort geschickt",
      hint: "Wer die Seite veröffentlicht hat, kann das korrigieren.",
      retry: "Erneut versuchen",
      figures: ["1.284", "42"],
    },
  ] as const)(
    "fails alone in $locale in a $frame frame: the artifact's words, Details, no Try again, no call again",
    TIMEOUT,
    async ({ locale, os, frame: frameKind, title, hint, retry, figures }) => {
      const page = await open({
        content: oddPage(),
        os,
        locale,
        runtime: {},
        frame: frameKind,
        // React reports every error a boundary catches on the console: the one expected here.
        expected: (message) => message.includes(THROWN),
      })
      try {
        const { frame } = page
        await frame.locator('[data-tile="Accounts"]').waitFor()
        const waiting = frame.getByRole("region", { name: "Waiting" })
        await waiting.locator('[data-slot="error-state"]').waitFor()
        expect(await frame.locator("[data-tile]").allInnerTexts()).toEqual(figures)
        expect(
          await waiting.locator('[data-slot="section-state"]').getAttribute("data-state"),
        ).toBe("error")
        const box = waiting.locator('[data-slot="error-state"]')
        expect(await box.locator("p").first().innerText()).toBe(title)
        expect(await box.innerText()).toContain(hint)
        expect(await textOf(frame)).not.toContain(THROWN)
        await box.locator("summary").click()
        expect(await box.locator("details pre").innerText()).toBe(THROWN)
        expect(await frame.getByRole("button", { name: retry }).count()).toBe(0)
        expect(await frame.locator("h1").count()).toBe(1)
        // One call per read, none again for the section that failed.
        const calls = await callsOf(frame)
        expect(calls.map(({ server, tool }) => `${server} ${tool}`).sort()).toEqual([
          "Acme CRM crm_count_accounts",
          "Pulse engine_process_stats",
        ])
        await page.shot(`render-failure-${locale}`)
        expect(page.problems).toEqual([])
      } finally {
        await page.close()
      }
    },
  )
})
