/**
 * Operation commands through `run()` with JSON nested deeper than `JSON.stringify` recurses (from
 * some 2,000 levels): an answer prints and is written as received, as one that does not parse, and
 * a `--body` is refused as one that does not parse; neither is an internal error.
 */

import { describe, expect, it } from "vitest"
import { errorOf } from "../../test/support/cli-operation.js"
import { fakeServer, json, text } from "../../test/support/fake-fetch.js"
import { execute, fakeRuntime, fileText } from "../../test/support/fake-runtime.js"
import type { OperationResult } from "../operation/result.js"
import { renderResult } from "../output/render.js"
import { run } from "./run.js"

/** An array nested `depth` levels around `inner`, without whitespace. */
function nested(depth: number, inner = "1"): string {
  return `${"[".repeat(depth)}${inner}${"]".repeat(depth)}`
}

/** An object nested `depth` levels under the key `a`, without whitespace. */
function keyed(depth: number): string {
  return `${'{"a":'.repeat(depth)}1${"}".repeat(depth)}`
}

const LONG = "9007199254740993"

function cli(answer: string, args: readonly string[]) {
  const server = fakeServer().on("GET", "/task", text(answer, "application/json"))
  return execute(run, ["task", "list", ...args], fakeRuntime({ fetch: server.fetch }))
}

describe("operation commands: an answer nested too deep to write as JSON", () => {
  it.each([
    ["2,500 levels", nested(2_500)],
    ["10,000 levels", nested(10_000)],
    ["10,000 levels around a Long", nested(10_000, LONG)],
  ])("prints it as received at %s", async (_name, answer) => {
    const result = await cli(answer, ["-o", "json"])
    expect(result.stderr).toBe("")
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(`${answer}\n`)
  })

  it("prints it as received as a table", async () => {
    const answer = nested(10_000)
    const result = await cli(answer, ["-o", "table"])
    expect(result.stderr).toBe("")
    expect(result.stdout).toBe(`${answer}\n`)
  })

  it("writes it as received to --out-file with --fields", async () => {
    const answer = keyed(10_000)
    const result = await cli(answer, ["--fields", "a", "--out-file", "/o"])
    expect(result.stderr).toBe("")
    expect(result.code).toBe(0)
    expect(fileText(result.runtime, "/o")).toBe(answer)
  })

  it("has no text to fall back on for the combined pages of --all", () => {
    const request = { method: "GET", url: "http://localhost:8080/engine-rest/task", headers: {} }
    const value = JSON.parse(nested(10_000)) as unknown
    const pages: OperationResult = { kind: "json", status: 200, value, request }
    const options = { format: "json", pretty: false, maxWidth: 80, showSecrets: false } as const
    expect(() => renderResult(pages, options)).toThrow(RangeError)
  })
})

describe("operation commands: a --body nested too deep to send", () => {
  it.each([
    ["2,500 levels", nested(2_500)],
    ["10,000 levels", nested(10_000)],
    ["10,000 levels around a Long", nested(10_000, LONG)],
  ])("refuses it as JSON that does not parse at %s", async (_name, body) => {
    const server = fakeServer().on("POST", "/message", json([]))
    const runtime = fakeRuntime({ fetch: server.fetch, files: { "deep.json": body } })
    const result = await execute(run, ["api", "POST", "/message", "--body", "@deep.json"], runtime)
    expect(errorOf(result.stderr)).toEqual({
      code: "USAGE",
      exitCode: 2,
      message: "Invalid JSON in --body (from deep.json): Maximum call stack size exceeded",
      hint: `Pass a JSON value, @file.json or - for stdin, e.g. --body '{"businessKey":"order-1"}'.`,
    })
    expect(server.requests).toEqual([])
  })
})
