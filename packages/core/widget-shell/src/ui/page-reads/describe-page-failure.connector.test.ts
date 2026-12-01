import { describe, expect, it } from "vitest"
import { catalogTextFindings } from "@miragon/pulse-ui/testing"
import { ToolResultError } from "../../protocol/tool-result.js"
import { ARTIFACT_PAGE_HINTS } from "../claude-artifact/artifact-hints.js"
import { NEUTRAL_PAGE_HINTS, PAGE_HINTS, type PageHints } from "../page-hints.js"
import type { FollowUp } from "../view-host.js"
import { AnswerShapeError } from "./answer-check.js"
import { describePageFailure } from "./describe-page-failure.js"
import { PageCallError } from "./page-call-error.js"

/**
 * A page's failure names the connection it came from ("Acme CRM"), in English and German: an
 * answer the read's check refused, without Try again and with what to do on each kind of page, its
 * issues only under Details; and a tool's error of that connection, however its caller handed it
 * on.
 */

const CRM = "Acme CRM"

/** An answer of `crm_accounts` on Acme CRM that the page's check refused. */
const REFUSED = new AnswerShapeError({ tool: "crm_accounts", connector: CRM }, [
  { message: "Invalid input: expected number, received string", path: ["total"] },
])

/** Each kind of page, by what its words say to do. */
const PAGES: ReadonlyArray<[name: string, followUp: FollowUp, hints: PageHints | undefined]> = [
  ["a chat", "chat", undefined],
  ["Pulse's own page", "none", PAGE_HINTS],
  ["a page outside Pulse", "none", NEUTRAL_PAGE_HINTS],
  ["a Claude artifact", "none", ARTIFACT_PAGE_HINTS],
]

const CHAT_HINT = {
  en: "Ask in the chat about the data instead.",
  de: "Frag stattdessen im Chat nach den Daten.",
}

describe("describePageFailure: an answer the read's check refused", () => {
  it.each([
    ["en", "Acme CRM sent an unexpected answer"],
    ["de", "Acme CRM hat eine unerwartete Antwort geschickt"],
  ] as const)(
    "%s: names the connection, says what to do on each page, no Try again",
    (l, title) => {
      for (const [page, followUp, pageHints] of PAGES) {
        const failure = describePageFailure(REFUSED, l, { followUp, pageHints })
        const hint = pageHints?.[l].unexpectedAnswer ?? CHAT_HINT[l]
        expect(failure, page).toEqual({ title, hint, details: REFUSED.message, permanent: true })
        expect(catalogTextFindings({ title, hint }, { language: l }), page).toEqual([])
      }
      // Whoever published a page outside Pulse can fix its check, a reload on Pulse's own may help.
      expect(ARTIFACT_PAGE_HINTS[l].unexpectedAnswer).toBe(NEUTRAL_PAGE_HINTS[l].unexpectedAnswer)
    },
  )

  it.each(["en", "de"] as const)(
    "%s: keeps the issues under Details, by the tool's name and the validator's words alone",
    (l) => {
      const failure = describePageFailure(REFUSED, l, { pageHints: ARTIFACT_PAGE_HINTS })
      // No sentence of the kit's own, so a German page shows no English beside its German title.
      expect(failure.details).toBe(
        "crm_accounts.total: Invalid input: expected number, received string",
      )
      expect(`${failure.title} ${failure.hint}`).not.toMatch(/total|Invalid input|crm_accounts/)
    },
  )

  it("says the data source where the page does not know the connection", () => {
    const unnamed = new AnswerShapeError({ tool: "crm_accounts" }, REFUSED.issues)
    expect(describePageFailure(unnamed, "de").title).toBe(
      "Die Datenquelle hat eine unerwartete Antwort geschickt",
    )
  })
})

describe("describePageFailure: a tool's error of a connection", () => {
  const text = "[500 Internal] The report could not be built"

  it.each([
    ["en", "Acme CRM reported an error (HTTP 500)"],
    ["de", "Acme CRM meldet einen Fehler (HTTP 500)"],
  ] as const)("%s: names it, as the tool's answer and as the caller's refusal", (l, title) => {
    for (const error of [
      new ToolResultError({ isError: true, content: [{ type: "text", text }] }, { connector: CRM }),
      new PageCallError("tool_error", text, { tool: "crm_report", connector: CRM }),
    ]) {
      expect(describePageFailure(error, l, { pageHints: ARTIFACT_PAGE_HINTS })).toEqual({
        title,
        hint: ARTIFACT_PAGE_HINTS[l].failed,
        details: text,
      })
    }
  })
})
