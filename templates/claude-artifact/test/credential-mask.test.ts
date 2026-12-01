import { describe, expect, it } from "vitest"
import { credentialsOf } from "../scripts/credentials.ts"

/**
 * How no credential's value leaves the recorder's client, the recorder or the dev server
 * (scripts/credential-mask.ts): a value of 8 characters or more wherever a line or a string of an
 * answer holds it, as it is and as JSON writes it; a shorter one, a tenant's id say, only whole, a
 * word of a line or a string of an answer that is it, so an answer's numbers, dates and names
 * reach the page and the recording as they came.
 */

const TOKEN = "eyJhbGciOiJSUzI1NiJ9.secret"
const API_KEY = "ak_live_7Hq2v9Lw"

describe("a line", () => {
  it("holds no value of 8 characters or more, as it is or as JSON writes it, wherever it stood", () => {
    const quoted = 'k"ey\\1 of the CRM'
    const { mask } = credentialsOf({
      MCP_TOKEN: TOKEN,
      MCP_HEADER_X_API_KEY: API_KEY,
      MCP_HEADER_X_QUOTED: quoted,
    })
    const text = `401: Bearer ${TOKEN} and ${JSON.stringify({ key: API_KEY, quoted })}, x${API_KEY}y`
    expect(mask(text)).toBe(
      '401: Bearer [MCP_TOKEN] and {"key":"[MCP_HEADER_X_API_KEY]","quoted":"[MCP_HEADER_X_QUOTED]"}, ' +
        "x[MCP_HEADER_X_API_KEY]y",
    )
  })

  it("holds no shorter value as a word of its own, and leaves one inside a number or a name", () => {
    const { mask } = credentialsOf({ MCP_HEADER_X_TENANT_ID: "42", MCP_HEADER_X_TENANT: "deals" })
    const page = '{"x-tenant-id":"42","x-tenant":"deals"}'
    expect(mask(`500: ${page}, tenant 42 refused`)).toBe(
      '500: {"x-tenant-id":"[MCP_HEADER_X_TENANT_ID]","x-tenant":"[MCP_HEADER_X_TENANT]"}, ' +
        "tenant [MCP_HEADER_X_TENANT_ID] refused",
    )
    const unchanged = "HTTP 422 after 1042 calls of deals-by-day, deals_2026 and v42"
    expect(mask(unchanged)).toBe(unchanged)
  })
})

describe("an answer", () => {
  const data = (tenant: unknown, key: unknown) => ({
    count: 42,
    total: 1042,
    at: "2026-12-01T10:42:00Z",
    page: "deals-by-day",
    note: "tenant 42",
    tenant,
    key,
  })

  it("keeps its numbers, dates and names, a shorter value masked only where a string is it whole", () => {
    const { maskAnswer, heldIn } = credentialsOf({
      MCP_TOKEN: TOKEN,
      MCP_HEADER_X_TENANT_ID: "42",
      MCP_HEADER_X_TENANT: "deals",
    })
    const sent = data("42", `Bearer ${TOKEN}`)
    const answer = {
      structuredContent: sent,
      content: [{ type: "text", text: JSON.stringify(sent) }],
    }
    const masked = data("[MCP_HEADER_X_TENANT_ID]", "Bearer [MCP_TOKEN]")
    const shown = maskAnswer(answer)
    expect(shown.structuredContent).toEqual(masked)
    // The text that holds the answer's JSON is read as the page reads it: as JSON.
    expect(JSON.parse(shown.content[0]?.text ?? "")).toEqual(masked)
    expect(heldIn(answer)).toEqual([
      { variable: "MCP_HEADER_X_TENANT_ID", path: "structuredContent.tenant" },
      { variable: "MCP_TOKEN", path: "structuredContent.key" },
      { variable: "MCP_HEADER_X_TENANT_ID", path: "content[0].text.tenant" },
      { variable: "MCP_TOKEN", path: "content[0].text.key" },
    ])
  })

  it("reads a top-level array in text, and leaves an answer that holds none as it came", () => {
    const { maskAnswer, heldIn } = credentialsOf({ MCP_HEADER_X_TENANT_ID: "42" })
    const rows = [{ day: "2026-12-01", count: 42 }, { tenant: "42" }, "42"]
    const answer = { content: [{ type: "text", text: JSON.stringify(rows) }] }
    expect(JSON.parse(maskAnswer(answer).content[0]?.text ?? "")).toEqual([
      rows[0],
      { tenant: "[MCP_HEADER_X_TENANT_ID]" },
      "[MCP_HEADER_X_TENANT_ID]",
    ])
    expect(heldIn(answer)).toEqual([
      { variable: "MCP_HEADER_X_TENANT_ID", path: "content[0].text[1].tenant" },
      { variable: "MCP_HEADER_X_TENANT_ID", path: "content[0].text[2]" },
    ])
    // Nothing to mask: the text stays as the server wrote it, its spacing too.
    const clean = { content: [{ type: "text", text: JSON.stringify(rows[0], null, 2) }] }
    expect(maskAnswer(clean)).toEqual(clean)
    expect(heldIn(clean)).toEqual([])
  })

  it("finds a value of 8 characters or more inside a string, an error's text say", () => {
    const { maskAnswer, heldIn } = credentialsOf({ MCP_HEADER_X_API_KEY: API_KEY })
    const answer = { isError: true, content: [{ type: "text", text: `Key ${API_KEY} expired.` }] }
    expect(maskAnswer(answer).content[0]?.text).toBe("Key [MCP_HEADER_X_API_KEY] expired.")
    expect(heldIn(answer)).toEqual([{ variable: "MCP_HEADER_X_API_KEY", path: "content[0].text" }])
    expect(credentialsOf({}).maskAnswer(answer)).toEqual(answer)
  })

  it("finds a value of 8 characters or more in a JSON text that JSON.parse reads with loss", () => {
    const ACCOUNT = "98765432109876543210" // beyond 2^53, parsed as 98765432109876540000
    const { maskAnswer, heldIn } = credentialsOf({
      MCP_HEADER_X_API_KEY: API_KEY,
      MCP_HEADER_X_ACCOUNT: ACCOUNT,
    })
    for (const [text, shown] of [
      [
        `{"error":"${API_KEY}","error":"denied"}`,
        '{"error":"[MCP_HEADER_X_API_KEY]","error":"denied"}',
      ],
      [
        `{"account":${ACCOUNT},"state":"locked"}`,
        '{"account":[MCP_HEADER_X_ACCOUNT],"state":"locked"}',
      ],
    ]) {
      const answer = { isError: true, content: [{ type: "text", text }] }
      expect(maskAnswer(answer).content[0]?.text).toBe(shown)
      expect(heldIn(answer)).toHaveLength(1)
    }
  })
})
