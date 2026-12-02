import { describe, expect, it } from "vitest"
import { subsetSchema } from "./schema-subset.js"

/**
 * A server's schema cut to what the check of a copy's recording reads: the subset's keywords and
 * those it stops at, at every depth, nothing else.
 */

describe("subsetSchema", () => {
  it("keeps the subset's keywords at every depth and drops every other", () => {
    const schema = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      title: "Answer",
      type: "object",
      properties: {
        state: { enum: ["open", "closed"], description: "the state" },
        id: { const: "q", examples: ["q"] },
        days: {
          type: "array",
          minItems: 1,
          items: { type: ["integer", "null"], minimum: 0, format: "int32" },
        },
        by: { anyOf: [{ type: "string", pattern: "^a" }], oneOf: [{ type: "null" }] },
        map: { type: "object", additionalProperties: { type: "integer", default: 0 } },
      },
      required: ["state"],
      additionalProperties: false,
      "x-vendor": { note: "kept by nothing" },
    }
    expect(subsetSchema(schema)).toEqual({
      type: "object",
      properties: {
        state: { enum: ["open", "closed"] },
        id: { const: "q" },
        days: { type: "array", items: { type: ["integer", "null"] } },
        by: { anyOf: [{ type: "string" }], oneOf: [{ type: "null" }] },
        map: { type: "object", additionalProperties: { type: "integer" } },
      },
      required: ["state"],
      additionalProperties: false,
    })
  })

  it("keeps the keywords the check stops at as marks, a reference as its pointer", () => {
    const schema = {
      $defs: { Day: { type: "object", description: "a day" } },
      properties: { day: { $ref: "#/$defs/Day", description: "the day" } },
      allOf: [{ type: "object", title: "A" }],
      not: { const: 1, title: "B" },
      if: { required: ["a"] },
      then: { required: ["b"] },
      items: [{ type: "string", title: "a tuple's" }],
      prefixItems: [{ type: "string", title: "C" }],
      patternProperties: { "^x-": { type: "string", title: "D" } },
      dependencies: { a: ["b"], c: { type: "object", title: "E" } },
      unevaluatedProperties: true,
    }
    expect(subsetSchema(schema)).toEqual({
      properties: { day: { $ref: "#/$defs/Day" } },
      allOf: [{ type: "object" }],
      not: { const: 1 },
      if: { required: ["a"] },
      items: [{ type: "string" }],
      prefixItems: [{ type: "string" }],
      patternProperties: { "^x-": { type: "string" } },
      dependencies: { a: ["b"], c: { type: "object" } },
      unevaluatedProperties: true,
    })
  })
})
