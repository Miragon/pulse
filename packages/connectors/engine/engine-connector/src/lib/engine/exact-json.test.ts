import { describe, expect, it } from "vitest"
import { changedByParse, parseExactJson } from "./exact-json.js"

describe("parseExactJson", () => {
  it("keeps an integer beyond 2^53 as its digits, at any depth", () => {
    expect(parseExactJson("9223372036854775807")).toBe("9223372036854775807")
    expect(parseExactJson('{"a":[-9007199254740993,{"b":9007199254740993}]}')).toEqual({
      a: ["-9007199254740993", { b: "9007199254740993" }],
    })
  })

  it("reads every other value as JSON.parse does", () => {
    expect(parseExactJson("9007199254740991")).toBe(9007199254740991)
    expect(parseExactJson("1e300")).toBe(1e300)
    expect(
      parseExactJson('{"amount":42.5,"ok":true,"none":null,"s":"9223372036854775807"}'),
    ).toEqual({ amount: 42.5, ok: true, none: null, s: "9223372036854775807" })
    expect(() => parseExactJson('{"cut": "yy')).toThrow(SyntaxError)
  })
})

describe("changedByParse (#919)", () => {
  it.each(["9007199254740993", "-9223372036854775808", '{"a":[1,{"b":9007199254740993}]}'])(
    "is true for %s, whose integer beyond 2^53 the parse reads as a string",
    (text) => {
      expect(changedByParse(text)).toBe(true)
    },
  )

  it.each([
    '"9007199254740993"',
    "9007199254740991",
    '{"s":"9007199254740993","n": 42 }',
    "1e300",
    "no JSON",
  ])("is false for %s, which it reads as its JSON holds it", (text) => {
    expect(changedByParse(text)).toBe(false)
  })
})
