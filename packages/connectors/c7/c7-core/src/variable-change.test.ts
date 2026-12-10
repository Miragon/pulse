import { RuntimeError, type VariableChange } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { variableChangeBody } from "./variable-change.js"

/** The body a change writes, as the C7 adapter and the SDK send it. */
const bodyOf = (change: VariableChange) => JSON.stringify(variableChangeBody(change))

/** The failure and words of a change refused before any request. */
function refusalOf(change: VariableChange): [string, string] {
  try {
    variableChangeBody(change)
  } catch (error) {
    if (RuntimeError.is(error)) return [error.failure, error.message]
    throw error
  }
  throw new Error("the change was not refused")
}

describe("variableChangeBody, a change of a variable with its type kept", () => {
  it.each([
    ["String", '"IBAN DE02"', '{"value":"IBAN DE02","type":"String"}'],
    ["Short", "-7", '{"value":-7,"type":"Short"}'],
    ["Integer", " 43 ", '{"value":43,"type":"Integer"}'],
    ["Long", "9007199254740993", '{"value":9007199254740993,"type":"Long"}'],
    ["Double", "107.65", '{"value":107.65,"type":"Double"}'],
    ["Double", "3", '{"value":3,"type":"Double"}'],
    ["Boolean", "false", '{"value":false,"type":"Boolean"}'],
    ["Boolean", "true", '{"value":true,"type":"Boolean"}'],
    ["Date", '"2026-10-22"', '{"value":"2026-10-22T00:00:00.000+0000","type":"Date"}'],
    ["Json", '{"big":9007199254740993}', '{"value":"{\\"big\\":9007199254740993}","type":"Json"}'],
    ["String", "null", '{"value":null,"type":"String"}'],
    ["Null", "null", '{"value":null,"type":"Null"}'],
  ])("writes a %s from %s, every digit kept", (type, valueJson, body) => {
    expect(bodyOf({ name: "value", valueJson, type })).toBe(body)
  })

  it.each([
    ["Integer", "4.5"],
    ["Long", '"9"'],
    ["Double", '"1.5"'],
    ["Boolean", "yes"],
    ["Date", '"tomorrow"'],
    ["Date", "1792663200000"],
    ["String", "4117"],
    ["Json", "{broken"],
    ["Null", "0"],
    ["Double", "1e400"],
  ])("refuses a %s from %s as no valid value of it", (type, valueJson) => {
    expect(refusalOf({ name: "value", valueJson, type })).toEqual([
      "rejected",
      `The new value of value is not a valid ${type}.`,
    ])
  })

  it.each(["Object", "Bytes", "Xml", "constructor"])("changes no variable of type %s", (type) => {
    expect(refusalOf({ name: "value", valueJson: '"x"', type })).toEqual([
      "rejected",
      `Pulse does not change variables of type ${type}.`,
    ])
  })
})

describe("variableChangeBody, a change without a type", () => {
  it.each([
    ['"text"', '{"value":"text","type":"String"}'],
    ['"42"', '{"value":"42","type":"String"}'],
    ["42", '{"value":42,"type":"Integer"}'],
    ["2147483648", '{"value":2147483648,"type":"Long"}'],
    ["9007199254740993", '{"value":9007199254740993,"type":"Long"}'],
    ["-9223372036854775808", '{"value":-9223372036854775808,"type":"Long"}'],
    ["9223372036854775808", '{"value":"9223372036854775808","type":"String"}'],
    ["1.5", '{"value":1.5,"type":"Double"}'],
    ["1e3", '{"value":1000,"type":"Double"}'],
    ["1e400", '{"value":"1e400","type":"String"}'],
    ["true", '{"value":true,"type":"Boolean"}'],
    ["null", '{"value":null,"type":"Null"}'],
    ['{"city":"Munich"}', '{"value":"{\\"city\\":\\"Munich\\"}","type":"Json"}'],
    ["[1, 2]", '{"value":"[1, 2]","type":"Json"}'],
  ])("types itself from %s", (valueJson, body) => {
    expect(bodyOf({ name: "fresh", valueJson })).toBe(body)
  })

  it.each(["{broken", "text", "007", ""])("refuses %j, which is no JSON", (valueJson) => {
    expect(refusalOf({ name: "fresh", valueJson })).toEqual([
      "rejected",
      "The new value of fresh is not valid JSON.",
    ])
  })
})
