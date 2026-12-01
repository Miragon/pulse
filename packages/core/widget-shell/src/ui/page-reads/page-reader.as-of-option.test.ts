import { describe, expect, it } from "vitest"
import { z } from "zod"
import type { ToolCaller } from "../browser-view-host.js"
import { classifyError, isPermanentError } from "../describe-error.js"
import { createTestQueryClient } from "../test-view-host.js"
import { UnexpectedAnswerError } from "../unexpected-answer.js"
import { readerOf, type PageCallOptions } from "./page-reader.js"

/**
 * When the server read an answer, as the page reads it off the answer (`asOf`), in place of the
 * reader's own reading: a `Date` or an ISO time, never later than the call's end; `false` for an
 * answer that names none (a field `asOf` that is a report's date), so the read counts from its
 * end; a time it cannot read as none; a reading that throws as an unexpected answer of the
 * connection. It reads the check's output. Plain Node, as the mutation run reads it.
 */

const NOW = Date.parse("2026-11-25T10:00:00.000Z")
const READ = "2026-11-25T09:58:00.000Z"
const REPORT = "2026-11-01"

/** A customer's answer: when the server read it, and a report's date that is no read's time. */
const ANSWER = { readAt: READ, asOf: REPORT, rows: 2 }

/** The times one call with `options` tells the run, and the connections it names. */
async function heard(options: PageCallOptions<typeof ANSWER>, answer: unknown = ANSWER) {
  const callTool: ToolCaller = async () => ({ structuredContent: answer })
  const times: number[] = []
  const from: Array<string | undefined> = []
  const read = readerOf(callTool, createTestQueryClient(), {
    timeZone: "UTC",
    now: () => new Date(NOW),
    connector: "Acme CRM",
    onAsOf: (at) => times.push(at),
    onConnector: (connector) => from.push(connector),
  })
  const data = await read.call("report", {}, options)
  return { data, times, from }
}

describe("a page's read: when the server read the answer, as the page names it", () => {
  it("reads the reader's own way without one: the answer's top-level asOf", async () => {
    expect((await heard({})).times).toEqual([Date.parse(REPORT)])
  })

  it("takes the page's time over the reader's, as a Date or as an ISO time", async () => {
    expect((await heard({ asOf: (data) => data.readAt })).times).toEqual([Date.parse(READ)])
    expect((await heard({ asOf: (data) => new Date(data.readAt) })).times).toEqual([
      Date.parse(READ),
    ])
  })

  it("tells no time for false, an answer whose asOf is a report's date: the read counts from its end", async () => {
    const { data, times } = await heard({ asOf: () => false })
    expect(times).toEqual([])
    expect(data).toEqual(ANSWER)
  })

  it("tells none for a field the answer leaves out or sends as null, as for false", async () => {
    const schema = z.object({ readAt: z.string().optional(), at: z.string().nullable() })
    const answer = { at: null }
    const callTool: ToolCaller = async () => ({ structuredContent: answer })
    const times: number[] = []
    const read = readerOf(callTool, createTestQueryClient(), {
      timeZone: "UTC",
      now: () => new Date(NOW),
      onAsOf: (at) => times.push(at),
    })
    // Typed by the check's output, an optional field and a nullable one, as a page names them.
    expect(await read.call("report", {}, { schema, asOf: (data) => data.readAt })).toEqual(answer)
    await read.call("report", { again: true }, { schema, asOf: (data) => data.at })
    expect(times).toEqual([])
  })

  it("tells none for a time it cannot read, a number among them, and the call's end for a later one", async () => {
    expect((await heard({ asOf: () => "this morning" })).times).toEqual([])
    expect((await heard({ asOf: () => new Date(Number.NaN) })).times).toEqual([])
    const seconds = (() => 1_764_064_680) as unknown as () => string
    expect((await heard({ asOf: seconds })).times).toEqual([])
    expect((await heard({ asOf: () => "2026-11-25T10:05:00.000Z" })).times).toEqual([NOW])
  })

  it("reads the check's output, the answer the call resolves", async () => {
    const schema = z.object({ readAt: z.string().transform((at) => `${at.slice(0, 16)}:30.000Z`) })
    const callTool: ToolCaller = async () => ({ structuredContent: ANSWER })
    const times: number[] = []
    const read = readerOf(callTool, createTestQueryClient(), {
      timeZone: "UTC",
      now: () => new Date(NOW),
      onAsOf: (at) => times.push(at),
    })
    await read.call("report", {}, { schema, asOf: (data) => data.readAt })
    expect(times).toEqual([Date.parse("2026-11-25T09:58:30.000Z")])
  })

  it("fails a reading that throws as an unexpected answer of the connection, permanent", async () => {
    const thrown = new TypeError("Cannot read properties of undefined (reading 'at')")
    const failure = await heard({
      asOf: () => {
        throw thrown
      },
    }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(UnexpectedAnswerError)
    expect((failure as UnexpectedAnswerError).cause).toBe(thrown)
    expect(classifyError(failure)).toMatchObject({
      kind: "unexpectedAnswer",
      source: { type: "connector", name: "Acme CRM" },
      raw: thrown.message,
    })
    expect(isPermanentError(failure)).toBe(true)
  })

  it("tells the connection each answer came from: the call's, else the caller's own", async () => {
    expect((await heard({})).from).toEqual(["Acme CRM"])
    expect((await heard({ connector: "Shop" })).from).toEqual(["Shop"])
    const callTool: ToolCaller = async () => ({ structuredContent: {} })
    const from: Array<string | undefined> = []
    const read = readerOf(callTool, createTestQueryClient(), {
      timeZone: "UTC",
      now: () => new Date(NOW),
      onConnector: (connector) => from.push(connector),
    })
    await read.call("a")
    expect(from).toEqual([undefined])
  })
})
