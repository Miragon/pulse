import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { repeatedKeyPath } from "./json-text.js"
import { repeatedKey } from "./parse.js"

describe("repeatedKeyPath", () => {
  it.each([
    ['{"a": 1, "a": 2}', ["a"]],
    ['{"x": {"a": 1, "a": 2}}', ["x", "a"]],
    ['{"x": [{"a": 1, "a": 2}]}', ["x", 0, "a"]],
    ['[1, [2, {"b": 1}], {"a": 1, "a": 2}]', [2, "a"]],
    ['{"x": [[], [0, {"a": {"b": 1, "c": 2, "b": 3}}]]}', ["x", 1, 1, "a", "b"]],
    ['{ "p" : { "q" : 1 , "q" : 2 } }', ["p", "q"]],
    ['{"a\\u002db": 1, "a-b": 2}', ["a-b"]],
  ])("finds the key %s repeats and the way to it", (text, path) => {
    expect(repeatedKeyPath(text)).toEqual(path)
  })

  it("names the key the text repeats first, wherever the object that lists it stands", () => {
    expect(repeatedKeyPath('{"x": {"a": 1, "a": 2}, "y": 1, "y": 2}')).toEqual(["x", "a"])
    expect(repeatedKeyPath('{"y": 1, "y": 2, "x": {"a": 1, "a": 2}}')).toEqual(["y"])
    expect(repeatedKeyPath('{"x": {"b": 1, "b": 2}, "z": {"c": 1, "c": 2}}')).toEqual(["x", "b"])
  })

  it.each([
    ['{"a": "x,\\"a\\"", "b": ["a", "a"], "c": {"a": 1}, "d": "{\\"e\\":1,\\"e\\":2}"}'],
    ['{"x": {"a": 1}, "a": 1}'],
    ['{"x": [1, 2], "y": {"z": [3]}, "w": {}}'],
    ['[{"a": 1}, {"a": 2}, [{"a": 3}]]'],
    ['"a"'],
    ["[]"],
    ["{}"],
  ])("finds none in %s, which lists each key once in each object", (text) => {
    expect(repeatedKeyPath(text)).toBeUndefined()
  })

  it("leaves an array as it closes, so the members after it count in their object", () => {
    expect(repeatedKeyPath('{"x": [1, 2], "y": 1, "y": 2}')).toEqual(["y"])
    expect(repeatedKeyPath('{"x": {"y": 1}, "y": [1], "y": 2}')).toEqual(["y"])
  })

  it("stops at the end of text that is no JSON", () => {
    expect(repeatedKeyPath("1, 2")).toBeUndefined()
    expect(repeatedKeyPath('{"a": "open')).toBeUndefined()
  })

  it("reads nesting deeper than any call stack in one pass", () => {
    const depth = 100_000
    const text = `${'{"a":'.repeat(depth)}{"b": 1, "b": 2}${"}".repeat(depth)}`

    const path = repeatedKeyPath(text)

    expect(path).toHaveLength(depth + 1)
    expect(path?.at(-1)).toBe("b")
    expect(path?.slice(0, -1).every((step) => step === "a")).toBe(true)
  })

  it("agrees with JSON.parse, which keeps each key of an object once", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(repeatedKeyPath(JSON.stringify(value, null, 1))).toBeUndefined()
      }),
    )
  })
})

describe("repeatedKey", () => {
  it("is a key twice at any depth, named by the way to it", () => {
    expect(repeatedKey('{"profiles": {}, "x": {"a": 1, "a": 2}}')).toEqual({
      code: "duplicate-key",
      key: "x.a",
    })
    expect(repeatedKey('{"x": [{"y": [0, {"a": 1, "a": 2}]}]}')).toEqual({
      code: "duplicate-key",
      key: "x[0].y[1].a",
    })
  })

  it("names no key when one on the way to it may be a credential typed in the wrong place", () => {
    expect(repeatedKey('{"x": {"sk_live 123": {"a": 1, "a": 2}}}')).toEqual({
      code: "duplicate-key",
    })
    expect(repeatedKey('{"x": {"sk_live 123": 1, "sk_live 123": 2}}')).toEqual({
      code: "duplicate-key",
    })
  })

  it("reads a file that starts with a byte order mark", () => {
    expect(repeatedKey('﻿{"a": 1, "a": 2}')).toEqual({ code: "duplicate-key", key: "a" })
  })

  it("is none for a file that lists each key once, and for text that is no JSON", () => {
    expect(repeatedKey('{"profiles": {"a": {"url": "http://a/x"}}, "x": [{"a": 1}]}')).toBe(
      undefined,
    )
    expect(repeatedKey('{"a": 1, "a": 2')).toBeUndefined()
  })
})
