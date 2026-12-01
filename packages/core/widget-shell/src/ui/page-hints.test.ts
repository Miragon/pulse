import { describe, expect, it } from "vitest"
import { ARTIFACT_PAGE_HINTS } from "./claude-artifact/artifact-hints.js"
import { describeError } from "./describe-error.js"
import { NEUTRAL_PAGE_HINTS, PAGE_HINTS, type PageHints } from "./page-hints.js"

/**
 * The page's words of what to do after a failure: Pulse's own pages lead to Pulse's start page
 * (`PAGE_HINTS`, `mountApp`'s default where a page has one), a page outside Pulse names no place of
 * Pulse's (`NEUTRAL_PAGE_HINTS`, the default where a page has no start page), and a Claude
 * artifact's are the neutral words with claude.ai's place. Their voice, their glossary and that
 * none sends the reader to a chat: kit-words.test.ts. The hosts' defaults:
 * browser-view-host.test.tsx and test-view-host.words.test.tsx.
 */

const LANGUAGES = ["en", "de"] as const

/** Pulse's start page, the one place of Pulse's a page's words lead to. */
const START_PAGE = { en: /start page/i, de: /Startseite/ } as const

/** A refusal of arguments the tool does not take, as any MCP server's SDK words it. */
const INVALID = 'MCP error -32602: Input validation error: Unknown key "n".'

describe("NEUTRAL_PAGE_HINTS: a page outside Pulse", () => {
  it.each(LANGUAGES)(
    "%s: names no place of Pulse's, where PAGE_HINTS lead to its start page",
    (l) => {
      const leading = (hints: PageHints) =>
        Object.values(hints[l]).filter((hint) => START_PAGE[l].test(hint ?? ""))
      expect(leading(PAGE_HINTS)).not.toEqual([])
      expect(leading(NEUTRAL_PAGE_HINTS)).toEqual([])
    },
  )

  it.each(LANGUAGES)(
    "%s: words every kind PAGE_HINTS words, and names no connection's place",
    (l) => {
      expect(Object.keys(NEUTRAL_PAGE_HINTS[l])).toEqual(
        expect.arrayContaining(Object.keys(PAGE_HINTS[l])),
      )
      expect(NEUTRAL_PAGE_HINTS[l].connectionPlace).toBeUndefined()
    },
  )

  it("holds the same keys in English and German", () => {
    expect(Object.keys(NEUTRAL_PAGE_HINTS.de).sort()).toEqual(
      Object.keys(NEUTRAL_PAGE_HINTS.en).sort(),
    )
  })

  it.each(LANGUAGES)("%s: are a Claude artifact's words without claude.ai's place", (l) => {
    const { connectionPlace, ...words } = ARTIFACT_PAGE_HINTS[l]
    expect(words).toEqual(NEUTRAL_PAGE_HINTS[l])
    expect(connectionPlace).toMatch(/^(at|unter) claude\.ai\//)
  })

  it("words a refused call on such a page for whoever published it, never Pulse's start page", () => {
    const page = { followUp: "none" } as const
    expect(describeError(INVALID, "en", { ...page, pageHints: PAGE_HINTS }).hint).toMatch(
      START_PAGE.en,
    )
    expect(describeError(INVALID, "en", { ...page, pageHints: NEUTRAL_PAGE_HINTS }).hint).toBe(
      "You'll find the reason under Details. Whoever published the page can fix the call.",
    )
    expect(describeError(INVALID, "de", { ...page, pageHints: NEUTRAL_PAGE_HINTS }).hint).toBe(
      "Den Grund findest du unter Details. Wer die Seite veröffentlicht hat, kann den Aufruf korrigieren.",
    )
  })
})
