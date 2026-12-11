import { describe, expect, it } from "vitest"
import { rawJson } from "./raw-json.js"
import {
  historicVariableMap,
  plainVariables,
  RAW_VARIABLES,
  RAW_VARIABLES_QUERY,
} from "./variables.js"

describe("plainVariables", () => {
  it("flattens scalar types, keeps the others typed and sorts by name", () => {
    const map = JSON.parse(
      JSON.stringify({
        text: { type: "String", value: "x", valueInfo: {} },
        amount: { type: "Integer", value: 5 },
        none: { type: "Null", value: null },
        empty: { type: "Long" },
        json: { type: "Json", value: "{}", valueInfo: {} },
        file: { type: "File", value: null, valueInfo: { filename: "a.txt" } },
        raw: 7,
        untyped: {},
      }),
    ) as unknown
    expect(plainVariables(map)).toEqual({
      amount: 5,
      empty: null,
      file: { type: "File", value: null, valueInfo: { filename: "a.txt" } },
      json: { type: "Json", value: "{}" },
      none: null,
      raw: 7,
      text: "x",
      untyped: { type: "", value: null },
    })
    expect(Object.keys(plainVariables(map))).toEqual([
      "amount",
      "empty",
      "file",
      "json",
      "none",
      "raw",
      "text",
      "untyped",
    ])
    expect(plainVariables(null)).toEqual({})
  })

  it("keeps the type of a whole number the wire handed as the string of its digits (#919)", () => {
    const digits = "9223372036854775807"
    expect(
      plainVariables({
        string: { type: "Long", value: digits, valueInfo: {} },
        short: { type: "Short", value: "7" },
        integer: { type: "Integer", value: "8" },
        bigint: { type: "Long", value: BigInt(digits) },
        raw: { type: "Long", value: rawJson(digits) },
        text: { type: "String", value: digits },
        decimal: { type: "Double", value: "1.5" },
      }),
    ).toEqual({
      bigint: BigInt(digits),
      decimal: "1.5",
      integer: { type: "Integer", value: "8" },
      raw: rawJson(digits),
      short: { type: "Short", value: "7" },
      string: { type: "Long", value: digits },
      text: digits,
    })
  })
})

describe("historicVariableMap", () => {
  it("keeps the rows of the process scope as a variable map", () => {
    expect(
      historicVariableMap(
        [
          { name: "a", type: "Integer", value: 1, activityInstanceId: "p1" },
          { name: "b", type: "String", value: "x", activityInstanceId: "task:1" },
          { type: "String", value: "nameless", activityInstanceId: "p1" },
        ],
        "p1",
      ),
    ).toEqual({ a: { type: "Integer", value: 1, valueInfo: undefined } })
  })
})

describe("RAW_VARIABLES", () => {
  it("is the one query flag every variable read sends", () => {
    expect(RAW_VARIABLES).toEqual({ deserializeValues: false })
  })

  it("is the same flag as the port's text query", () => {
    expect(RAW_VARIABLES_QUERY).toEqual({
      deserializeValues: String(RAW_VARIABLES.deserializeValues),
    })
  })
})
