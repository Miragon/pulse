import { describe, expect, it } from "vitest"
import { type ClusterValueOptions, ClusterValues } from "../../src/inspection/cluster-values.js"
import { readJson, variableOf } from "../support/inspected-detail.js"

const WHOLE: ClusterValueOptions = { readJson }
const CUT = { readJson, mostCharacters: 5 }
const changing = { readJson: (text: string) => ({ value: `<${text}>`, changed: true }) }
const failing = (error: Error) => ({
  readJson: () => {
    throw error
  },
})
const read = (valueJson: string, options = WHOLE) =>
  ClusterValues.of(variableOf("v", valueJson), options)
const preview = (valueJson: string, options = WHOLE) =>
  ClusterValues.of(variableOf("v", valueJson, true), options)

describe("ClusterValues", () => {
  it("reads a value's JSON, and a text that is none or nests too deep as it is", () => {
    expect(read('{"a":[1]}')).toStrictEqual({ value: { a: [1] } })
    expect(read("no JSON")).toStrictEqual({ value: "no JSON" })
    expect(read("[[[", failing(new RangeError("too deep")))).toStrictEqual({ value: "[[[" })
    expect(() => read("1", failing(new TypeError("a bug")))).toThrow("a bug")
  })

  it("gives the cluster's JSON beside a value its reading changed", () => {
    expect(read("42", changing)).toStrictEqual({ value: "<42>", valueJson: "42" })
  })

  it("cuts a string by its characters, any other value by its JSON", () => {
    expect(read('"12345"', CUT)).toStrictEqual({ value: "12345" })
    expect(read('"123456"', CUT)).toStrictEqual({
      value: "12345",
      truncated: true,
      valueLength: 6,
    })
    expect(read("12345", CUT)).toStrictEqual({ value: 12_345 })
    expect(read("[1,23]", CUT)).toStrictEqual({ value: "[1,23", truncated: true, valueLength: 6 })
  })

  it("cuts a value its reading changed by its JSON", () => {
    expect(read("123456", { ...changing, mostCharacters: 5 })).toStrictEqual({
      value: "12345",
      truncated: true,
      valueLength: 6,
    })
  })

  it("marks a preview, its length unknown, and cuts it too", () => {
    expect(preview('{"a": 12')).toStrictEqual({ value: '{"a": 12', truncated: true })
    expect(preview('{"a": 12', CUT)).toStrictEqual({ value: '{"a":', truncated: true })
  })

  it.each([
    ['"abc', "abc"],
    ['"abc"', "abc"],
    ['"a\\nb', "a\nb"],
    ['"a\\', "a"],
    ['"a\\u00', "a"],
    ['"a\\u00e4', "aä"],
    ['"a\\"b', 'a"b'],
  ])("reads the preview %j as far as it holds the string's characters whole", (text, value) => {
    expect(preview(text)).toStrictEqual({ value, truncated: true })
  })

  it("keeps a preview its reading makes no string", () => {
    const number = { readJson: () => ({ value: 1, changed: false }) }
    expect(preview('"abc', number)).toStrictEqual({ value: '"abc', truncated: true })
  })
})
