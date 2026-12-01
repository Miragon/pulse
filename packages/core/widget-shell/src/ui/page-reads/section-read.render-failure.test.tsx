// @vitest-environment happy-dom
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SectionState, SectionStateGroup, UI_MESSAGES } from "@miragon/pulse-ui"
import { ARTIFACT_PAGE_HINTS } from "../claude-artifact/artifact-hints.js"
import { NEUTRAL_PAGE_HINTS } from "../page-hints.js"
import { playRecording } from "../recording.js"
import {
  click,
  mountReads,
  phaseOf,
  RECORDING,
  swappableCaller,
  textOf,
  unmountReads,
} from "./page-reads.test-support.js"
import { usePageReads } from "./page-gate.js"
import type { PageReader } from "./page-reader.js"
import { useSectionRead } from "./section-read.js"

/**
 * A section whose content throws on its read's answer fails alone: `useSectionRead` words it
 * through `describePageFailure` as an answer the page did not expect, permanent (Try again would
 * read the same answer from the reader's 30 s cache), the thrown text under Details only, its hint
 * never pointing to Details it does not show. The page's other sections keep their data, no read
 * runs again for it, and the page's Refresh reads past the cache and tries the content again on
 * its answer, an unchanged one included, since the content's own state may have thrown.
 */

const BROKEN = "Cannot read properties of undefined (reading 'running')"
const TITLE = {
  en: "The data source sent an unexpected answer",
  de: "Die Datenquelle hat eine unerwartete Antwort geschickt",
}

beforeEach(() => {
  // React reports every error a boundary catches on the console: expected here.
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  unmountReads()
  vi.restoreAllMocks()
})

const played = () => playRecording(RECORDING, { connector: "Pulse" })

interface Stats {
  readonly now?: { readonly running: number }
  readonly running?: number
}

/** A section on the recording's `stats`, its content `show` of the answer. */
function section(id: string, show: (stats: Stats) => number | undefined) {
  return function Section() {
    const read = useSectionRead(["stats", "a"], (reader: PageReader) =>
      reader.call<Stats>("stats", { key: "a" }),
    )
    return (
      <div data-testid={id}>
        <SectionState state={read.state} onRetry={read.retry}>
          {(stats) => <output>{show(stats)}</output>}
        </SectionState>
      </div>
    )
  }
}

/** Reads `now.running`, which the recording's answer lacks: the page expected another shape. */
const Odd = section("odd", (stats) => {
  if (stats.now === undefined) throw new TypeError(BROKEN)
  return stats.now.running
})
const Running = section("running", (stats) => stats.running)

function Plain() {
  const read = useSectionRead(["plain"], (reader) => reader.call<{ n: number }>("plain"))
  return (
    <div data-testid="plain">
      <SectionState state={read.state} onRetry={read.retry}>
        {(answer) => <output>{answer.n}</output>}
      </SectionState>
    </div>
  )
}

function RefreshButton() {
  const { refresh } = usePageReads()
  return (
    <button type="button" onClick={refresh}>
      Refresh
    </button>
  )
}

function Page() {
  return (
    <main>
      <h1>Orders</h1>
      <RefreshButton />
      <SectionStateGroup>
        <Running />
        <Odd />
        <Plain />
      </SectionStateGroup>
    </main>
  )
}

const buttonsOf = (container: HTMLElement) =>
  [...container.querySelectorAll("button")].map((button) => button.textContent)

describe("useSectionRead: content that throws on the read's answer", () => {
  it("fails its section alone as an unexpected answer: the page's hint, Details, no Try again, no read again", async () => {
    const caller = swappableCaller(played().callTool)
    const container = await mountReads(Page, { callTool: caller.callTool, locale: "en" })
    expect(textOf(container, "running")).toBe("3")
    expect(textOf(container, "plain")).toBe("1")
    expect(phaseOf(container, "odd")).toBe("error")
    const odd = container.querySelector('[data-testid="odd"]')
    expect(odd?.querySelector("[data-slot='error-state'] p")?.textContent).toBe(TITLE.en)
    // A page without a start page gets the words of a page outside Pulse (`defaultPageHints`).
    expect(odd?.textContent).toContain(NEUTRAL_PAGE_HINTS.en.unexpectedAnswer)
    expect(odd?.querySelector("details pre")?.textContent).toBe(BROKEN)
    expect(buttonsOf(container)).toEqual(["Refresh"])
    expect([...container.querySelectorAll("h1, h2, h3")].map((h) => h.textContent)).toEqual([
      "Orders",
    ])
    // One call per read: the failure retried nothing.
    expect(caller.calls.map(({ tool }) => tool).sort()).toEqual(["plain", "stats"])
  })

  it("says it with an artifact's words in German", async () => {
    const container = await mountReads(Page, {
      callTool: played().callTool,
      locale: "de",
      pageHints: ARTIFACT_PAGE_HINTS,
    })
    const odd = textOf(container, "odd")
    expect(odd).toContain(TITLE.de)
    expect(odd).toContain(ARTIFACT_PAGE_HINTS.de.unexpectedAnswer)
    expect(textOf(container, "running")).toBe("3")
  })

  it("says it once for two sections that fail alike on one answer", async () => {
    const Twin = section("twin", (stats) => {
      if (stats.now === undefined) throw new TypeError(BROKEN)
      return stats.now.running
    })
    const container = await mountReads(
      () => (
        <SectionStateGroup>
          <Odd />
          <Twin />
        </SectionStateGroup>
      ),
      { callTool: played().callTool, locale: "en" },
    )
    expect(textOf(container, "odd")).toContain(TITLE.en)
    expect(textOf(container, "twin")).toBe(UI_MESSAGES.en.sectionState.sameRenderFailure)
  })

  it("renders the content anew once the page's Refresh reads an answer it can show", async () => {
    const caller = swappableCaller(played().callTool)
    const container = await mountReads(Page, { callTool: caller.callTool, locale: "en" })
    expect(phaseOf(container, "odd")).toBe("error")
    caller.answer(async () => ({ structuredContent: { running: 4, now: { running: 4 }, n: 2 } }))
    await click(container, "Refresh")
    expect(phaseOf(container, "odd")).toBe("ready")
    expect(textOf(container, "odd")).toBe("4")
    expect(textOf(container, "running")).toBe("4")
  })

  it.each([
    ["an error without words", () => new Error(), undefined],
    ["an object without a message", () => ({ code: "NO_ROWS" }), undefined],
    [
      "an object with a message",
      () => ({ message: "no rows in the answer" }),
      "no rows in the answer",
    ],
  ])(
    "shows %s under Details as it reads, the hint pointing to no Details",
    async (_, thrown, details) => {
      const Thrower = section("odd", () => {
        // A page may throw anything; typed as an error only for the type checker.
        throw thrown() as Error
      })
      const container = await mountReads(Thrower, {
        callTool: played().callTool,
        locale: "en",
        pageHints: ARTIFACT_PAGE_HINTS,
      })
      const odd = container.querySelector('[data-testid="odd"]')
      expect(odd?.textContent).toContain(ARTIFACT_PAGE_HINTS.en.unexpectedAnswer)
      expect(odd?.querySelector("details pre")?.textContent).toBe(details)
      expect(odd?.textContent).not.toContain("[object Object]")
      if (details === undefined) expect(odd?.textContent).not.toContain("Details")
    },
  )

  it("renders the content anew on the page's Refresh after its own click threw on an unchanged answer", async () => {
    function Expandable({ stats }: { readonly stats: Stats }) {
      const [expanded, setExpanded] = useState(false)
      if (expanded) throw new TypeError("an expanded row reads a field the answer lacks")
      return (
        <button type="button" onClick={() => setExpanded(true)}>
          {`Expand ${String(stats.running)}`}
        </button>
      )
    }
    function Rows() {
      const read = useSectionRead(["stats", "a"], (reader: PageReader) =>
        reader.call<Stats>("stats", { key: "a" }),
      )
      return (
        <div data-testid="rows">
          <SectionState state={read.state} onRetry={read.retry}>
            {(stats) => <Expandable stats={stats} />}
          </SectionState>
        </div>
      )
    }
    const caller = swappableCaller(played().callTool)
    const container = await mountReads(
      () => (
        <>
          <RefreshButton />
          <Rows />
        </>
      ),
      { callTool: caller.callTool, locale: "en", pageHints: ARTIFACT_PAGE_HINTS },
    )
    await click(container, "Expand 3")
    expect(textOf(container, "rows")).toContain(TITLE.en)
    await click(container, "Refresh")
    expect(caller.refreshes("stats")).toEqual([false, true])
    expect(phaseOf(container, "rows")).toBe("ready")
    expect(textOf(container, "rows")).toBe("Expand 3")
  })
})
