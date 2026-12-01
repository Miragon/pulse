import { describe, expect, it } from "vitest"
import { ARTIFACT_PAGE_HINTS } from "./claude-artifact/artifact-hints.js"
import { classifyError, describeError, isPermanentError } from "./describe-error.js"
import { PAGE_HINTS } from "./page-hints.js"
import { describePageFailure } from "./page-reads/describe-page-failure.js"
import { UnexpectedAnswerError } from "./unexpected-answer.js"

/**
 * An answer a page cannot show (its section's content threw on it) is the kind
 * `unexpectedAnswer`: permanent, the page's own failure, so no source or status is read from what
 * was thrown, and its text only under Details.
 */

/** What a page's content throws on an answer of another shape, its text naming an engine. */
const THROWN = new TypeError("[503 x] Cannot read properties of undefined (reading 'engine')")

describe("UnexpectedAnswerError", () => {
  it("keeps what was thrown as its cause and its text as its message", () => {
    const error = new UnexpectedAnswerError(THROWN)
    expect(error.name).toBe("UnexpectedAnswerError")
    expect(error.cause).toBe(THROWN)
    expect(error.message).toBe(THROWN.message)
    expect(new UnexpectedAnswerError("not a number").message).toBe("not a number")
  })

  it.each([
    ["an object's message", { message: " no rows " }, "no rows"],
    ["no text for an object without one", { code: "NO_ROWS" }, null],
    ["no text for an error without words", new Error(), null],
    ["no text for a number", 42, null],
  ])("reads %s as its text, never an object's string", (_, thrown, raw) => {
    const error = new UnexpectedAnswerError(thrown)
    expect(error.cause).toBe(thrown)
    expect(classifyError(error)).toMatchObject({ kind: "unexpectedAnswer", raw, reason: raw })
    expect(describeError(error, "en").details).toBe(raw)
  })

  it("is classified as an unexpected answer of the data source, no status, permanent", () => {
    const error = new UnexpectedAnswerError(THROWN)
    expect(classifyError(error)).toEqual({
      kind: "unexpectedAnswer",
      source: { type: "unknown" },
      raw: THROWN.message,
      reason: THROWN.message,
      mayHaveApplied: false,
    })
    expect(isPermanentError(error)).toBe(true)
    // The same text thrown by anything else stays the server's failure it reads as.
    expect(classifyError(THROWN)).toMatchObject({ kind: "unreachable", source: { type: "engine" } })
    expect(isPermanentError(THROWN)).toBe(false)
  })

  it.each([
    ["en", "The data source sent an unexpected answer"],
    ["de", "Die Datenquelle hat eine unerwartete Antwort geschickt"],
  ] as const)(
    "%s: says what happened, the chat's way out in a chat, a page's on a page",
    (l, title) => {
      const error = new UnexpectedAnswerError(THROWN)
      const chat = describeError(error, l)
      expect(chat).toMatchObject({ kind: "unexpectedAnswer", title, details: THROWN.message })
      expect(chat.hint).toMatch(/chat/i)
      const page = describeError(error, l, { followUp: "none", pageHints: PAGE_HINTS })
      expect(page.hint).toBe(PAGE_HINTS[l].unexpectedAnswer)
    },
  )

  it.each(["en", "de"] as const)(
    "%s: a page's failure without Try again, whoever published an artifact named",
    (l) => {
      const failure = describePageFailure(new UnexpectedAnswerError(THROWN), l, {
        pageHints: ARTIFACT_PAGE_HINTS,
      })
      expect(failure).toEqual({
        title: describeError(new UnexpectedAnswerError(THROWN), l).title,
        hint: ARTIFACT_PAGE_HINTS[l].unexpectedAnswer,
        details: THROWN.message,
        permanent: true,
      })
      expect(failure.hint).toMatch(l === "en" ? /Whoever published the page/ : /veröffentlicht/)
    },
  )
})
