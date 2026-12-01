import { describe, expect, expectTypeOf, it } from "vitest"
import { z } from "zod"
import { ToolResultError, type ToolResult } from "../../protocol/tool-result.js"
import type { ToolCaller } from "../browser-view-host.js"
import { classifyError, isPermanentError } from "../describe-error.js"
import { createTestQueryClient } from "../test-view-host.js"
import { UnexpectedAnswerError } from "../unexpected-answer.js"
import { AnswerShapeError } from "./answer-check.js"
import { createPageReader, readerOf } from "./page-reader.js"
import type { StandardSchemaIssue, StandardSchemaV1 } from "./standard-schema.js"

/**
 * A page's read checks its answer (`schema`, a Standard Schema validator): the call resolves the
 * check's output, typed by it; an answer it refuses fails as an `AnswerShapeError` of the call's
 * tool and connection, an unexpected answer no retry changes, its issues the text under Details;
 * the call keeps the answer as sent. A tool's error names its connection too. Plain Node, as the
 * mutation run reads it.
 */

const NOW = () => new Date("2026-11-25T10:00:00.000Z")

/** A caller over `answers` by tool, each a tool's result as it is, counting the calls. */
function caller(answers: Readonly<Record<string, ToolResult>>) {
  const calls: string[] = []
  const callTool: ToolCaller = async (tool) => {
    calls.push(tool)
    const answer = answers[tool]
    if (answer === undefined) throw new Error(`no answer for ${tool}`)
    return answer
  }
  return { callTool, calls }
}

const structured = (value: unknown): ToolResult => ({ structuredContent: value })
const text = (value: string): ToolResult => ({ content: [{ type: "text", text: value }] })

const ACCOUNTS = z.object({ total: z.number(), rows: z.array(z.object({ name: z.string() })) })

/** What a call rejects with, or a failure where it resolves. */
async function refusalOf(answer: Promise<unknown>): Promise<unknown> {
  return answer.then(
    (value) => {
      throw new Error(`resolved ${JSON.stringify(value)}`)
    },
    (thrown: unknown) => thrown,
  )
}

/** A Standard Schema validator of the page's own, without a library: a count that is a number. */
function countSchema(asynchronously = false): StandardSchemaV1<unknown, { count: number }> {
  const validate = (value: unknown) => {
    const count = (value as { count?: unknown } | null)?.count
    return typeof count === "number"
      ? { value: { count } }
      : { issues: [{ message: "Expected a number", path: [{ key: "count" }] }] }
  }
  return {
    "~standard": {
      version: 1,
      vendor: "page",
      validate: asynchronously ? (value) => Promise.resolve(validate(value)) : validate,
    },
  }
}

describe("a page's call with a schema", () => {
  it("resolves the check's output, typed by it: one description of the answer", async () => {
    const answer = { total: 2, rows: [{ name: "Acme" }, { name: "Initech" }], extra: true }
    const { callTool } = caller({ crm_accounts: structured(answer) })
    const read = createPageReader(callTool)
    const accounts = await read.call("crm_accounts", {}, { schema: ACCOUNTS })
    expectTypeOf(accounts).toEqualTypeOf<{ total: number; rows: { name: string }[] }>()
    // zod's output: the keys the schema names, the others stripped.
    expect(accounts).toEqual({ total: 2, rows: [{ name: "Acme" }, { name: "Initech" }] })
    const untyped = await read.call("crm_accounts")
    expectTypeOf(untyped).toEqualTypeOf<unknown>()
  })

  it.each([
    ["at once", false],
    ["in a promise", true],
  ])("takes any Standard Schema validator, one that answers %s too", async (_, later) => {
    const { callTool } = caller({ a: structured({ count: 3 }), b: structured({ count: "3" }) })
    const read = createPageReader(callTool, { connector: "Shop" })
    expect(await read.call("a", {}, { schema: countSchema(later) })).toEqual({ count: 3 })
    const refused = await refusalOf(read.call("b", {}, { schema: countSchema(later) }))
    expect(refused).toBeInstanceOf(AnswerShapeError)
    expect(refused).toMatchObject({
      tool: "b",
      connector: "Shop",
      issues: [{ message: "Expected a number", path: [{ key: "count" }] }],
      message: "b.count: Expected a number",
    })
  })

  it("fails an answer it refuses as an unexpected answer of the call's connection, permanent, its issues the details", async () => {
    const answer = { total: "2", rows: [{ name: "Acme" }, { name: 7 }] }
    const { callTool } = caller({ crm_accounts: structured(answer) })
    const read = createPageReader(callTool, { connector: "Pulse" })
    const refused = await refusalOf(
      read.call("crm_accounts", {}, { schema: ACCOUNTS, connector: "Acme CRM" }),
    )
    expect(refused).toBeInstanceOf(AnswerShapeError)
    expect(refused).toBeInstanceOf(UnexpectedAnswerError)
    const shape = refused as AnswerShapeError
    expect([shape.name, shape.tool, shape.connector]).toEqual([
      "AnswerShapeError",
      "crm_accounts",
      "Acme CRM",
    ])
    expect(shape.issues.map((issue) => issue.path)).toEqual([["total"], ["rows", 1, "name"]])
    expect(shape.message.split("\n")).toEqual([
      `crm_accounts.total: ${String(shape.issues[0]?.message)}`,
      `crm_accounts.rows.1.name: ${String(shape.issues[1]?.message)}`,
    ])
    expect(classifyError(refused)).toEqual({
      kind: "unexpectedAnswer",
      source: { type: "connector", name: "Acme CRM" },
      raw: shape.message,
      reason: shape.message,
      mayHaveApplied: false,
    })
    expect(isPermanentError(refused)).toBe(true)
  })

  it("names the caller's own connection where the call names none, and none where neither does", async () => {
    const { callTool } = caller({ a: structured({ count: "x" }) })
    const own = await refusalOf(
      createPageReader(callTool, { connector: "Pulse" }).call("a", {}, { schema: countSchema() }),
    )
    expect((own as AnswerShapeError).connector).toBe("Pulse")
    const none = await refusalOf(
      createPageReader(callTool).call("a", {}, { schema: countSchema() }),
    )
    expect((none as AnswerShapeError).connector).toBeUndefined()
    expect(classifyError(none).source).toEqual({ type: "unknown" })
  })

  it("keeps the answer as the server sent it: another read checks it its own way, with no second call", async () => {
    const { callTool, calls } = caller({ a: structured({ count: 4, more: 1 }) })
    const read = readerOf(callTool, createTestQueryClient(), { timeZone: "UTC", now: NOW })
    const strict = z.object({ count: z.string() })
    await expect(read.call("a", {}, { schema: strict })).rejects.toBeInstanceOf(AnswerShapeError)
    expect(await read.call("a", {}, { schema: countSchema() })).toEqual({ count: 4 })
    expect(await read.call("a")).toEqual({ count: 4, more: 1 })
    expect(calls).toEqual(["a"])
  })

  it("refuses an answer the check throws on, its text the one issue, none where it has none", async () => {
    const throwing = (thrown: unknown): StandardSchemaV1<unknown, never> => ({
      "~standard": {
        version: 1,
        vendor: "page",
        validate: () => {
          throw thrown
        },
      },
    })
    const { callTool } = caller({ a: structured({}) })
    const read = createPageReader(callTool, { connector: "Shop" })
    const broken = await refusalOf(read.call("a", {}, { schema: throwing(new TypeError(" bad ")) }))
    expect(broken).toBeInstanceOf(AnswerShapeError)
    expect((broken as AnswerShapeError).issues).toEqual([{ message: "bad" }])
    expect((broken as Error).message).toBe("a: bad")
    const silent = await refusalOf(read.call("a", {}, { schema: throwing(42) }))
    expect(silent).toBeInstanceOf(AnswerShapeError)
    expect((silent as AnswerShapeError).issues).toEqual([])
    // Details names the tool alone where the check said nothing.
    expect((silent as Error).message).toBe("a")
  })

  it("writes at most ten issues under Details, each by its path from the tool, and counts the rest", async () => {
    const issues: StandardSchemaIssue[] = [
      { message: "whole" },
      { message: "empty path", path: [] },
      { message: "symbol", path: [Symbol("k"), { key: 0 }, "x"] },
      ...Array.from({ length: 9 }, (_, n) => ({ message: `m${n}`, path: [n] })),
    ]
    const schema: StandardSchemaV1<unknown, never> = {
      "~standard": { version: 1, vendor: "page", validate: () => ({ issues }) },
    }
    const { callTool } = caller({ a: structured({}) })
    const refused = await refusalOf(createPageReader(callTool).call("a", {}, { schema }))
    expect((refused as AnswerShapeError).issues).toBe(issues)
    // The tool's name and the validator's words only: no English of the kit's on a German page.
    expect((refused as Error).message.split("\n")).toEqual([
      "a: whole",
      "a: empty path",
      "a.Symbol(k).0.x: symbol",
      ...Array.from({ length: 7 }, (_, n) => `a.${n}: m${n}`),
      "… +2",
    ])
  })
})

describe("a page's call of a tool that answers in text only", () => {
  it("checks the text's JSON, as the call decodes it", async () => {
    const { callTool } = caller({ report: text('{"count":5}') })
    const read = createPageReader(callTool, { connector: "Reports" })
    expect(await read.call("report", {}, { schema: countSchema() })).toEqual({ count: 5 })
  })

  it("fails a text that is no JSON as an unexpected answer of the connection, permanent", async () => {
    const { callTool } = caller({ report: text("All good, 5 rows.") })
    const read = createPageReader(callTool, { connector: "Reports" })
    const refused = await refusalOf(read.call("report", {}, { schema: countSchema() }))
    expect(refused).toBeInstanceOf(AnswerShapeError)
    expect(classifyError(refused)).toMatchObject({
      kind: "unexpectedAnswer",
      source: { type: "connector", name: "Reports" },
    })
    expect(isPermanentError(refused)).toBe(true)
    // Without a schema the text is the answer, as before.
    expect(await read.call("report")).toBe("All good, 5 rows.")
  })

  it("hands a text that is no JSON to the check as the text: one that takes a string takes it", async () => {
    const { callTool } = caller({ report: text("All good, 5 rows.") })
    const read = createPageReader(callTool, { connector: "Reports" })
    expect(await read.call("report", {}, { schema: z.string() })).toBe("All good, 5 rows.")
  })
})

describe("a tool's error on a page's call", () => {
  const failure = (message: string): ToolResult => ({
    isError: true,
    content: [{ type: "text", text: message }],
  })

  it("names the call's tool and connection, the caller's own where the call names none", async () => {
    const { callTool } = caller({ a: failure("[503] down") })
    const read = createPageReader(callTool, { connector: "Pulse" })
    const own = await refusalOf(read.call("a"))
    expect(own).toBeInstanceOf(ToolResultError)
    expect(own).toMatchObject({ tool: "a", connector: "Pulse", message: "[503] down" })
    expect(classifyError(own).source).toEqual({ type: "connector", name: "Pulse" })
    const named = await refusalOf(read.call("a", {}, { connector: "Acme CRM" }))
    expect(named).toMatchObject({ tool: "a", connector: "Acme CRM" })
    const none = await refusalOf(createPageReader(callTool).call("a"))
    expect(none).toMatchObject({ tool: "a", connector: undefined })
    expect(classifyError(none).source).toEqual({ type: "unknown" })
  })
})
