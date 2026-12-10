import { describe, expect, it } from "vitest"
import { cut, failureText, logLines, sanitize } from "./log-text.js"

/** The one rule a caller's text in the server's log holds to (log-text.ts). */

/** A line feed, a carriage return, a next line, a line and a paragraph separator. */
const BREAKS = "\n\r\u0085\u{2028}\u{2029}"

describe("sanitize and cut", () => {
  it("writes every control, format and separator character as ?", () => {
    expect(sanitize(`a${BREAKS}\t\u001b‮\u{E0001}b`)).toBe("a?????????b")
  })

  it("cuts after max characters and marks the cut", () => {
    expect(cut("abcdef", 3)).toBe("abc…")
    expect(cut("abc", 3)).toBe("abc")
  })
})

describe("logLines", () => {
  it("breaks at line feeds only and escapes every other such character as JSON does", () => {
    expect(logLines(`a\nb\r\u0085\u{2028}\u{2029}\t‮\u{E0001}c`)).toEqual([
      "a",
      "b\\u000d\\u0085\\u2028\\u2029\\u0009\\u202e\\udb40\\udc01c",
    ])
  })

  it("keeps a JSON text the JSON it was", () => {
    const value = { said: `x${BREAKS}\u{E0001}y`, list: [1, "z"] }
    const lines = logLines(JSON.stringify(value, null, 2))
    expect(lines).toHaveLength(7)
    expect(JSON.parse(lines.join("\n"))).toEqual(value)
  })
})

describe("failureText", () => {
  it("indents every line after the first, a message's own lines too", () => {
    const error = new Error(`one\ntwo\u{2028}three`)
    const [first, ...rest] = failureText(error).split("\n")
    expect(first).toBe("Error: one")
    expect(rest[0]).toBe("  two\\u2028three")
    expect(rest.every((line) => line.startsWith("  "))).toBe(true)
  })

  it("shows what is no error as node does", () => {
    expect(failureText("down")).toBe("'down'")
    expect(failureText(undefined)).toBe("undefined")
  })
})
