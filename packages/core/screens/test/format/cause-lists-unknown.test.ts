import { describe, expect, test } from "vitest"
import { CauseLists } from "../../src/index.js"
import { Causes } from "../builder/support/causes.js"

const PROD_A = Causes.data(
  { definitions: [Causes.summary("order", 3)], items: Causes.many(1, 3) },
  Causes.request(),
  "prod-a",
)
const UNLISTED = Causes.data({}, Causes.request({ unread: ["noProcessListed"] }), "c8-eu")

describe("the cause lists of several engines, one of which lists no process to the reader", () => {
  test("count that engine as not read, never as 0, and say why", () => {
    const merged = CauseLists.merged([PROD_A, UNLISTED], ["prod-b"])

    expect(merged.engines).toStrictEqual([
      expect.objectContaining({ engine: "prod-a" }),
      { engine: "c8-eu", asOf: null, read: null, unread: ["noProcessListed"] },
      { engine: "prod-b", asOf: null, read: null },
    ])
    expect(merged.totals).toStrictEqual({ engines: 1, processes: 1, incidents: 3, lastHour: 0 })
    expect(merged.complete).toBe(true)
  })
})
