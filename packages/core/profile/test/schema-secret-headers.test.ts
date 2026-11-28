/**
 * The JSON Schema's secret headers come from the one rule, isSecretHeader over SECRET_NAME_PARTS:
 * its pattern is their alternation, each letter in either case and matched anywhere in the name,
 * its description names them, and the two agree on every part, on the headers the rule documents
 * and on random header names, so an editor marks exactly what the readers refuse.
 */

import { readFileSync } from "node:fs"
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { isSecretHeader, SECRET_NAME_PARTS } from "../src/headers.js"

interface HeadersNode {
  readonly description: string
  readonly patternProperties: Readonly<Record<string, unknown>>
}

const SCHEMA = JSON.parse(
  readFileSync(new URL("../schema/pulse.schema.json", import.meta.url), "utf8"),
) as {
  readonly definitions: { readonly profile: { readonly properties: { headers: HeadersNode } } }
}
const HEADERS = SCHEMA.definitions.profile.properties.headers
const [PATTERN = ""] = Object.keys(HEADERS.patternProperties)
/** As an editor's validator reads it: a `u` regex, unanchored (JSON Schema's `pattern`). */
const SCHEMA_SECRET = new RegExp(PATTERN, "u")

/** A part (lower case) as the schema spells it: each letter as a class of both cases, no `i` flag. */
const caseless = (part: string) =>
  part.replace(/[a-z]/g, (char) => `[${char.toUpperCase()}${char}]`)

/** The headers the rule names as its sources, and names that carry no secret. */
const DOCUMENTED: readonly (readonly [string, boolean])[] = [
  ...[
    "Authorization",
    "Proxy-Authorization",
    "Cookie",
    "Set-Cookie",
    "X-API-Key",
    "Ocp-Apim-Subscription-Key",
    "X-Functions-Key",
    "apikey",
    "X-Goog-Api-Key",
    "X-Auth-Key",
    "Private-Token",
    "X-Vault-Token",
    "X-JWT-Assertion",
    "X-CSRF-Token",
    "X-Session-Id",
    "X-Client-Secret",
    "X-Password",
    "X-Passwd",
    "X-Client-Credential",
    "Idempotency-Key",
  ].map((name) => [name, true] as const),
  ...["X-Tenant-Id", "Accept", "X-Request-Id", "Content-Type", "X-A"].map(
    (name) => [name, false] as const,
  ),
]

describe("the JSON Schema's secret headers", () => {
  it("are one pattern: SECRET_NAME_PARTS in either case, matched anywhere", () => {
    expect(Object.keys(HEADERS.patternProperties)).toHaveLength(1)
    expect(PATTERN).toBe(SECRET_NAME_PARTS.map(caseless).join("|"))
  })

  it("name every part in the description", () => {
    expect(HEADERS.description).toContain(
      `${SECRET_NAME_PARTS.slice(0, -1).join(", ")} or ${SECRET_NAME_PARTS.at(-1) ?? ""}`,
    )
  })

  it.each(SECRET_NAME_PARTS)("agree with isSecretHeader on %s in any case and place", (part) => {
    for (const name of [part, part.toUpperCase(), `X-${part}-Id`, `${part}X`]) {
      expect(isSecretHeader(name), name).toBe(true)
      expect(SCHEMA_SECRET.test(name), name).toBe(true)
    }
  })

  it.each(DOCUMENTED)("agree with isSecretHeader on %s: %s", (name, secret) => {
    expect(isSecretHeader(name)).toBe(secret)
    expect(SCHEMA_SECRET.test(name)).toBe(secret)
  })

  it("agree with isSecretHeader on random header names", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,24}$/), (name) => {
        expect(SCHEMA_SECRET.test(name), name).toBe(isSecretHeader(name))
      }),
      { numRuns: 2000 },
    )
  })
})
