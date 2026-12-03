/**
 * Which texts the lossless parse reads with its reviver (#767, the CPU of a cluster's large
 * answers): the reviver costs for every value, a Camunda 8 cluster's page of 1,000 jobs parses
 * about seven times as long with it, so a text whose every run of 16 digits sits inside a string
 * (a cluster's keys) is read by `JSON.parse` alone, and only a text that may hold an integer
 * beyond 2^53 outside a string takes the reviver. That each reads what the reviver would,
 * json-equivalence.test.ts holds.
 */
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"
import { INTEGER_MODES, type IntegerMode, parseJson } from "../src/index.js"

const LOSSLESS = INTEGER_MODES.filter((mode) => mode !== "number")

/** A cluster's page: its keys, 16 digits each, are strings, its counts small numbers. */
const CLUSTER_PAGE = JSON.stringify({
  items: Array.from({ length: 3 }, (_, n) => ({
    jobKey: String(2251799813685249n + BigInt(n)),
    retries: 3,
    processInstanceKey: "2251799813685248",
    worker: "",
  })),
  page: { totalItems: 3, endCursor: "WzIyNTE3OTk4MTM2ODUyNTFd" },
})

let parse: MockInstance<typeof JSON.parse>

beforeEach(() => {
  parse = vi.spyOn(JSON, "parse")
})

afterEach(() => {
  parse.mockRestore()
})

/** Whether `parseJson` read `text` in `mode` with a reviver. */
function revived(text: string, mode: IntegerMode): boolean {
  parse.mockClear()
  parseJson(text, mode)
  expect(parse).toHaveBeenCalledTimes(1)
  return parse.mock.calls[0]?.[1] !== undefined
}

describe("the lossless parse takes its reviver only where an integer may need it", () => {
  it.each(LOSSLESS)("reads a cluster's page without it (%s)", (mode) => {
    expect(revived(CLUSTER_PAGE, mode)).toBe(false)
  })

  it.each(LOSSLESS)("reads numbers of fewer than 16 digits without it (%s)", (mode) => {
    expect(revived("[999999999999999,-999999999999999,1.5,2e300,-0]", mode)).toBe(false)
    expect(revived(" 999999999999999", mode)).toBe(false)
    // The digits of a fraction follow its point, not a `[`, `:` or `,`.
    expect(revived('{"ratio":0.12345678901234567}', mode)).toBe(false)
  })

  it.each(LOSSLESS)("takes it for 16 digits wherever a value starts (%s)", (mode) => {
    for (const text of [
      "[9007199254740993]",
      "[1,-9007199254740993]",
      '{"value":9007199254740993}',
      '{"value": \t\n\r -9007199254740993}',
      "9007199254740993",
      " \t\n\r-9007199254740993",
      // 16 digits that are still safe: the scan does not weigh them, the reviver does.
      "[1000000000000000]",
    ]) {
      expect(revived(text, mode), text).toBe(true)
    }
  })

  it("never takes it for numbers", () => {
    expect(revived("[9007199254740993]", "number")).toBe(false)
  })
})
