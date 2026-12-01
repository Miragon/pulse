import { describe, expect, it } from "vitest"
import { decodeToolResult, ToolResultError, type ToolResult } from "../protocol/tool-result.js"
import { classifyError, describeError } from "./describe-error.js"
import { PageCallError } from "./page-reads/page-call-error.js"
import { UnexpectedAnswerError } from "./unexpected-answer.js"

/**
 * Who failed, as the words name it: the engine a text names by its id first, then the connection
 * a page's call went to (`connector` on its error), then an engine the text names without an id,
 * else the data source. A chat's view knows no connection, so its words stay as they were.
 */

const result = (text: string): ToolResult => ({ isError: true, content: [{ type: "text", text }] })

/** The tool error `decodeToolResult` throws for `text`, of `connector` where the call knew it. */
function toolError(text: string, connector?: string): unknown {
  try {
    decodeToolResult(result(text), connector === undefined ? undefined : { tool: "t", connector })
  } catch (thrown) {
    return thrown
  }
  throw new Error("decodeToolResult did not throw")
}

const BY_ID = "[503 ServiceUnavailable] connection to engine prod failed (engine prod)"
const BARE = "[500 ProcessEngineException] engine failed to evaluate the gateway"
const SILENT = "socket timed out"

describe("the chat's words: no connection is known, so they stay the engine's or the data source's", () => {
  it.each([
    [
      "en",
      BY_ID,
      "Engine prod is unreachable (HTTP 503)",
      "Check that the engine is running, or pick another engine.",
    ],
    [
      "de",
      BY_ID,
      "Die Engine prod ist nicht erreichbar (HTTP 503)",
      "Prüf, ob die Engine läuft, oder wähl eine andere Engine.",
    ],
    [
      "en",
      BARE,
      "The engine reported an error (HTTP 500)",
      "You'll find the reason under Details. Try again, or ask in the chat.",
    ],
    [
      "de",
      BARE,
      "Die Engine meldet einen Fehler (HTTP 500)",
      "Den Grund findest du unter Details. Versuch es noch mal oder frag im Chat nach.",
    ],
    ["en", SILENT, "The data source did not respond in time", "Try again in a moment."],
    ["de", SILENT, "Die Datenquelle antwortet nicht rechtzeitig", "Versuch es gleich noch mal."],
  ])("%s: %s", (locale, text, title, hint) => {
    for (const error of [toolError(text), new ToolResultError(result(text)), new Error(text)]) {
      expect(describeError(error, locale)).toEqual({
        kind: classifyError(error).kind,
        title,
        hint,
        details: text,
      })
    }
  })

  it.each([
    ["en", "The data source sent an unexpected answer", "Ask in the chat about the data instead."],
    [
      "de",
      "Die Datenquelle hat eine unerwartete Antwort geschickt",
      "Frag stattdessen im Chat nach den Daten.",
    ],
  ])("%s: an answer the view cannot show", (locale, title, hint) => {
    const words = describeError(new UnexpectedAnswerError(new TypeError("x")), locale)
    expect([words.title, words.hint]).toEqual([title, hint])
  })
})

describe("the words of a page's failure name its connection", () => {
  it("tries the engine's id first, then the connection, then an engine named without one", () => {
    const sources = [BY_ID, BARE, SILENT].map((text) => classifyError(toolError(text, "Acme CRM")))
    expect(sources.map((facts) => facts.source)).toEqual([
      { type: "engine", id: "prod" },
      { type: "connector", name: "Acme CRM" },
      { type: "connector", name: "Acme CRM" },
    ])
    expect(classifyError(toolError(BARE)).source).toEqual({ type: "engine" })
  })

  it.each([
    ["en", "Acme CRM is unreachable (HTTP 503)", "Check the connection, then try again."],
    [
      "de",
      "Acme CRM ist nicht erreichbar (HTTP 503)",
      "Prüf die Verbindung und versuch es noch mal.",
    ],
  ])(
    "%s: says the connection's name in the title, a hint for any server",
    (locale, title, hint) => {
      const words = describeError(toolError("[503] down", "Acme CRM"), locale)
      expect(words).toEqual({ kind: "unreachable", title, hint, details: "[503] down" })
    },
  )

  it.each([
    ["en", "Acme CRM sent an unexpected answer"],
    ["de", "Acme CRM hat eine unerwartete Antwort geschickt"],
  ])("%s: names the connection an unexpected answer came from", (locale, title) => {
    const error = new UnexpectedAnswerError(new TypeError("[503] engine x"), "Acme CRM")
    expect(describeError(error, locale).title).toBe(title)
    // The page's own failure: no status read from what it threw, the connection its source.
    const facts = classifyError(error)
    expect([facts.kind, facts.status, facts.source]).toEqual([
      "unexpectedAnswer",
      undefined,
      { type: "connector", name: "Acme CRM" },
    ])
  })

  it("reads the connection of a page's refusal by the server's text too, and no blank name", () => {
    const refusal = new PageCallError("tool_error", "[502] gateway", { connector: "Shop" })
    expect(describeError(refusal, "en").title).toBe("Shop is unreachable (HTTP 502)")
    for (const blank of ["", "  "]) {
      expect(classifyError(toolError("[502] gateway", blank)).source).toEqual({ type: "unknown" })
    }
    expect(classifyError({ message: "[502] gateway", connector: 7 }).source).toEqual({
      type: "unknown",
    })
  })
})
