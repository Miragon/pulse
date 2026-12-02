import { describe, expect, it } from "vitest"
import type { ListedTool } from "../protocol/recording-format.js"
import type { ToolResult } from "../protocol/tool-result.js"
import { toolCallFindings } from "./tool-call-findings.js"

/**
 * A call held to its tool as the server lists it, on the documented subset of JSON Schema: the
 * read-only mark, the arguments against the input schema and the answer against the output
 * schema by key paths and JSON types, and nothing below what the subset leaves out.
 */

const READ_ONLY = { readOnlyHint: true }
const answer = (structuredContent: unknown): ToolResult => ({ structuredContent })
/** The findings of a call with `args` on a read-only tool of `inputSchema`. */
const inputFindings = (args: Record<string, unknown>, inputSchema: Record<string, unknown>) =>
  toolCallFindings(
    { arguments: args, result: answer({}) },
    { name: "t", inputSchema, annotations: READ_ONLY },
  )
/** The findings of an answer `result` on a read-only tool of `outputSchema`. */
const outputFindings = (result: ToolResult, outputSchema: Record<string, unknown>) =>
  toolCallFindings({ arguments: {}, result }, { name: "t", outputSchema, annotations: READ_ONLY })

const DESK_INPUT = {
  type: "object",
  properties: {
    queue: { type: "string", minLength: 1 },
    days: { type: "integer", maximum: 31 },
    bucket: { type: "string", enum: ["day", "hour"] },
    scope: { const: "queue" },
    since: { anyOf: [{ type: "string" }, { type: "null" }] },
    filter: {
      type: "object",
      properties: { tags: { type: "array", items: { type: "string" } } },
      required: ["tags"],
      additionalProperties: false,
    },
  },
  required: ["queue"],
  additionalProperties: false,
}

describe("toolCallFindings: a call's arguments against the input schema", () => {
  it("passes arguments the schema takes, its bounds unchecked", () => {
    const args = { queue: "q", days: 400, bucket: "day", scope: "queue", since: null }
    expect(inputFindings({ ...args, filter: { tags: ["a"] } }, DESK_INPUT)).toEqual([])
  })

  it("names a required key, a key it does not take, a type, an enum, a const and a nested one", () => {
    const args = {
      days: 1.5,
      bucket: "week",
      scope: "desk",
      since: 3,
      timeZone: "Europe/Berlin",
      filter: { tags: ["a", 2], extra: true },
    }
    expect(inputFindings(args, DESK_INPUT)).toEqual([
      "lacks the required queue",
      "passes days as number, where the input schema takes integer",
      'passes bucket "week", not one of ["day","hour"]',
      'passes scope "desk", not one of ["queue"]',
      "passes since as number, where the input schema takes string or null",
      "passes timeZone, which the input schema does not take (additionalProperties: false)",
      "passes filter.tags[] as number, where the input schema takes string",
      "passes filter.extra, which the input schema does not take (additionalProperties: false)",
    ])
    expect(inputFindings({ queue: "q", filter: {} }, DESK_INPUT)).toEqual([
      "lacks the required filter.tags",
    ])
  })

  it("names arguments that are no object, and takes any key of an open object", () => {
    expect(
      toolCallFindings(
        { arguments: [] as unknown as Record<string, unknown>, result: answer({}) },
        { name: "t", inputSchema: DESK_INPUT, annotations: READ_ONLY },
      ),
    ).toEqual(["passes its arguments as array, where the input schema takes object"])
    expect(inputFindings({ anything: 1 }, { type: "object" })).toEqual([])
  })

  it("holds a union of objects to the keys every branch requires, and an array without items to nothing", () => {
    const inputSchema = {
      anyOf: [
        {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id", "key"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: { key: { type: "string" } },
          required: ["key"],
          additionalProperties: false,
        },
        { type: "array" },
      ],
    }
    expect(inputFindings({ id: "a" }, inputSchema)).toEqual(["lacks the required key"])
    expect(inputFindings({ key: 3 }, inputSchema)).toEqual([
      "passes key as number, where the input schema takes string",
    ])
    expect(
      toolCallFindings(
        { arguments: [1, "x"] as unknown as Record<string, unknown>, result: answer({}) },
        { name: "t", inputSchema, annotations: READ_ONLY },
      ),
    ).toEqual([])
  })

  it("checks nothing below a $ref, an allOf, a not, an if, a union beside keywords or no type", () => {
    for (const schema of [
      { $ref: "#/$defs/args" },
      { allOf: [{ type: "string" }] },
      { not: { type: "object" } },
      { if: { type: "object" }, then: {} },
      { type: "object", anyOf: [{ type: "string" }] },
      { description: "any arguments" },
      { anyOf: [{ type: "string" }, { $ref: "#/x" }] },
    ]) {
      expect(inputFindings({ x: 1 }, { type: "object", properties: { x: schema } })).toEqual([])
    }
    expect(inputFindings({ x: 1 }, { $ref: "#/$defs/args" })).toEqual([])
  })

  it("checks nothing of an object that takes keys beside its properties by a keyword it skips", () => {
    const closed = { type: "object", properties: { a: { type: "string" } } }
    for (const beside of [
      { patternProperties: { "^x-": { type: "string" } } },
      { dependentSchemas: { a: { properties: { "x-a": { type: "string" } } } } },
      { unevaluatedProperties: { type: "string" } },
    ]) {
      const schema = { ...closed, ...beside, additionalProperties: false }
      expect(inputFindings({ a: 1, "x-a": "1" }, schema)).toEqual([])
    }
  })

  it("names a key an open object's properties do not name, as the server may ignore it", () => {
    const open = { type: "object", properties: { queue: { type: "string" } } }
    for (const rest of [{}, { additionalProperties: true }, { additionalProperties: {} }]) {
      expect(inputFindings({ queue: "q", team: "t" }, { ...open, ...rest })).toEqual([
        "passes team, which the input schema does not name, so the server may ignore it",
      ])
    }
    // A map's values beside its named keys take any key of their schema.
    const map = { ...open, additionalProperties: { type: "integer" } }
    expect(inputFindings({ queue: "q", a: 1, b: "2" }, map)).toEqual([
      "passes b as string, where the input schema takes integer",
    ])
  })
})

describe("toolCallFindings: an answer against the output schema", () => {
  const DAYS = {
    type: "object",
    properties: {
      open: { type: "integer" },
      days: {
        type: "array",
        items: {
          type: "object",
          properties: { date: { type: "string" }, opened: { type: ["integer", "null"] } },
          additionalProperties: false,
        },
      },
      byQueue: { type: "object", additionalProperties: { type: "integer" } },
      meta: { type: "object" },
    },
    additionalProperties: false,
  }

  it("passes an answer whose key paths and types the schema takes, its required keys unheld", () => {
    const days = [{ date: "d", opened: null }, { opened: 4 }]
    const kept = { open: 3, days, byQueue: { a: 1 }, meta: { any: [1] } }
    expect(outputFindings(answer(kept), { ...DAYS, required: ["open", "missing"] })).toEqual([])
  })

  it("names a key path's type, a key it does not name and a map's value, each element once", () => {
    const days = [{ date: 1, opened: "4", reopened: 0 }, { date: 2 }]
    expect(
      outputFindings(answer({ open: "3", days, byQueue: { a: "x" }, extra: {} }), DAYS),
    ).toEqual([
      "answers with open as string, where the output schema takes integer",
      "answers with days[].date as number, where the output schema takes string",
      "answers with days[].opened as string, where the output schema takes integer or null",
      "answers with days[].reopened, which the output schema does not name (additionalProperties: false)",
      "answers with byQueue.a as string, where the output schema takes integer",
      "answers with extra, which the output schema does not name (additionalProperties: false)",
    ])
  })

  it("names a key path the page reads that an open schema no longer names, renamed or dropped", () => {
    const open = (properties: Record<string, unknown>) => ({ type: "object", properties })
    const schema = open({
      queue: { type: "string" },
      days: { type: "array", items: open({ date: { type: "string" }, openedCount: {} }) },
    })
    const kept = { queue: "q", open: 3, days: [{ date: "d", opened: 4 }] }
    expect(outputFindings(answer(kept), schema)).toEqual([
      "answers with open, which the output schema does not name, so the server may drop it",
      "answers with days[].opened, which the output schema does not name, so the server may drop it",
    ])
    // An object that names no property takes any key: a map, or an answer the server leaves open.
    expect(outputFindings(answer(kept), { type: "object" })).toEqual([])
  })

  it("takes a recording's placeholder of free text for an enum or a const, never for a type", () => {
    const state = (schema: Record<string, unknown>) => ({
      type: "object",
      properties: { state: schema },
    })
    const leftOut = answer({ state: "Text left out of the recording (1)" })
    expect(outputFindings(leftOut, state({ type: "string", enum: ["open", "closed"] }))).toEqual([])
    expect(outputFindings(leftOut, state({ const: "open" }))).toEqual([])
    expect(outputFindings(leftOut, state({ type: "integer" }))).toEqual([
      "answers with state as string, where the output schema takes integer",
    ])
    // An argument is never left out: the page passed it as it stands.
    expect(
      inputFindings({ state: "Text left out of the recording (1)" }, state({ const: "open" })),
    ).toEqual(['passes state "Text left out of the recording (1)", not one of ["open"]'])
  })

  it("reads an answer in its text, and holds no error answer and no empty one", () => {
    const text = (json: string): ToolResult => ({ content: [{ type: "text", text: json }] })
    expect(outputFindings(text('{"open":"3"}'), DAYS)).toEqual([
      "answers with open as string, where the output schema takes integer",
    ])
    expect(outputFindings(text("[1]"), DAYS)).toEqual([
      "answers as array, where the output schema takes object",
    ])
    expect(outputFindings({ isError: true, content: [{ type: "text", text: "x" }] }, DAYS)).toEqual(
      [],
    )
    expect(outputFindings({ content: [] }, DAYS)).toEqual([])
  })
})

describe("toolCallFindings: the tool's read-only mark", () => {
  it("names a tool without readOnlyHint: true, whose claim it cannot check either way", () => {
    const call = { arguments: {}, result: answer({}) }
    const unmarked: ListedTool[] = [
      { name: "t" },
      { name: "t", annotations: {} },
      { name: "t", annotations: { readOnlyHint: false } },
    ]
    for (const tool of unmarked) {
      expect(toolCallFindings(call, tool)).toEqual([
        "is not marked read-only (readOnlyHint: true), and a page calls only tools that read",
      ])
    }
    // A server that marks a writing tool read-only passes: annotations are its own claim.
    expect(toolCallFindings(call, { name: "t", annotations: READ_ONLY })).toEqual([])
  })
})
