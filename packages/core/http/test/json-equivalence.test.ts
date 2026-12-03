/**
 * The lossless parse reads every text as the reviver alone did (#767): `parseJson` skips its
 * reviver where no integer beyond 2^53 can stand outside a string (json-reviver.test.ts), and here
 * every text, valid or not, reads the same in each mode as the parse before that, kept below as
 * the oracle: the same value, down to its types, -0, its keys' order and their descriptors, or the
 * same error. The one text it reads otherwise is nested deeper than the reviver's recursion holds.
 */
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { INTEGER_MODES, type IntegerMode, parseJson } from "../src/index.js"

interface SourceJson {
  parse(
    text: string,
    reviver: (key: string, value: unknown, context: { readonly source?: string }) => unknown,
  ): unknown
  rawJSON(text: string): unknown
  isRawJSON(value: unknown): value is { readonly rawJSON: string }
}

const SOURCE_JSON = JSON as unknown as SourceJson

/** The parse as it was before the scan: the reviver over every value in each lossless mode. */
function oracle(text: string, integers: IntegerMode): unknown {
  if (integers === "number") return JSON.parse(text) as unknown
  return SOURCE_JSON.parse(text, (_key, value, context) => {
    const source = context.source
    if (typeof value !== "number" || Number.isSafeInteger(value)) return value
    if (source === undefined || !/^-?\d+$/.test(source)) return value
    if (integers === "string") return source
    return integers === "bigint" ? BigInt(source) : SOURCE_JSON.rawJSON(source)
  })
}

/** A value as text that tells apart what `toEqual` does not: types, -0, order, descriptors. */
function shapeOf(value: unknown): string {
  if (SOURCE_JSON.isRawJSON(value)) return `raw(${value.rawJSON})`
  if (typeof value === "number") return Object.is(value, -0) ? "number(-0)" : `number(${value})`
  if (typeof value !== "object" || value === null) return `${typeof value}(${String(value)})`
  const prototype = Array.isArray(value)
    ? "array"
    : Object.getPrototypeOf(value) === Object.prototype
  const keys = Reflect.ownKeys(value).map((key) => {
    const { value: entry, ...flags } = Object.getOwnPropertyDescriptor(value, key) ?? {}
    return `${String(key)}:${JSON.stringify(flags)}=${shapeOf(entry)}`
  })
  return `${String(prototype)}{${keys.join(",")}}`
}

/** What `parse` makes of a text: its value's shape, or the error it threw. */
function outcomeOf(parse: () => unknown): string {
  try {
    return shapeOf(parse())
  } catch (error) {
    const { name, message } = error as Error
    return `${name}: ${message}`
  }
}

function expectAsOracle(text: string): void {
  for (const mode of INTEGER_MODES) {
    expect(
      outcomeOf(() => parseJson(text, mode)),
      `${mode} of ${text}`,
    ).toBe(outcomeOf(() => oracle(text, mode)))
  }
}

const BIG = "9223372036854775807"

/** Valid texts at each edge of the scan and the reviver. */
const VALID: Readonly<Record<string, string>> = {
  "a cluster's page": `{"items":[{"jobKey":"2251799813685249","retries":3}],"page":{"totalItems":1}}`,
  "a Long, bare, at the start": BIG,
  "a Long past whitespace": ` \t\n\r-${BIG}`,
  "a Long after [": `[${BIG}]`,
  "a Long after ,": `[true,${BIG}]`,
  "a Long after :": `{"a":${BIG}}`,
  "a Long below zero": `[-${BIG}]`,
  "the edge of 2^53": "[9007199254740991,9007199254740992,-9007199254740992,-9007199254740991]",
  "past 2^53 in 16 digits, at the start": "-9007199254740993",
  "16 safe digits": "[1000000000000000,-1000000000000000]",
  "exponents and fractions": `[1e20,1E+20,-1.5e-7,${BIG}.0,${BIG}e0,0.12345678901234567]`,
  "past the doubles": `[${"9".repeat(400)},-${"1".repeat(400)}]`,
  "minus zero": "[-0,0,-0.0,-0e0]",
  "escapes before digits": `["\\"",${BIG},"\\\\","\\\\\\"${BIG}","\\u0022:${BIG}"]`,
  "digits after a separator inside a string": `{"a:${BIG}":"[${BIG}, :${BIG}"}`,
  "__proto__ as a key": `{"__proto__":${BIG},"b":{"__proto__":[1]}}`,
  "a key twice, the Long first": `{"a":${BIG},"a":1}`,
  "a key twice, the Long last": `{"a":1,"a":${BIG}}`,
  nesting: `[[[{"a":[{"b":${BIG}}],"c":"${BIG}"}]],[]]`,
  "whitespace everywhere": ` {\t"a"\n:\r[ ${BIG} ,\n-${BIG}\t] , "b" : true } `,
  "a string alone": `"${BIG}"`,
  "keys that are indexes": `{"2":${BIG},"1":"x","b":1,"0":null}`,
  ...Object.fromEntries(
    Object.entries({
      "a space": " ",
      "a tab": "\t",
      "a line feed": "\n",
      "a return": "\r",
    }).flatMap(([name, gap]) => [
      [`a Long past ${name} after [`, `[${gap}${BIG}]`],
      [`a Long past ${name} at the start`, `${gap}${BIG}`],
    ]),
  ),
}

/** Texts that are no JSON, each with and without a Long. */
const INVALID = [
  "",
  " ",
  "{",
  `[${BIG}`,
  "[1,]",
  `{"a":${BIG},}`,
  "01",
  `0${BIG}`,
  `\u00a0${BIG}`,
  "\ufeff1",
  "[1] x",
  `[${BIG}] x`,
  "NaN",
  "[+1]",
  "[.5]",
  "[1.]",
  "[1e]",
  `"${BIG}`,
  `'${BIG}'`,
  `{"a" ${BIG}}`,
  `[- ${BIG}]`,
]

describe("parseJson reads every text as the reviver did", () => {
  it.each(Object.entries(VALID))("%s", (_name, text) => {
    expect(() => JSON.parse(text) as unknown).not.toThrow()
    expectAsOracle(text)
  })

  it.each(INVALID)("throws as it did on %j", (text) => {
    expect(() => JSON.parse(text) as unknown).toThrow(SyntaxError)
    expectAsOracle(text)
  })

  it("reads a text nested past the reviver's recursion as JSON.parse does", () => {
    // The reviver recursed into every level and ran out of stack past a few thousand; a text
    // without a long integer no longer takes it.
    const deep = `${"[".repeat(100_000)}${"]".repeat(100_000)}`
    for (const mode of INTEGER_MODES) expect(Array.isArray(parseJson(deep, mode))).toBe(true)
  })
})

/**
 * A number literal: small, near 2^53, beyond it in 16 digits, a Long, past the doubles, a
 * fraction, an exponent, -0.
 */
const numberLiteral = fc.oneof(
  fc.integer().map(String),
  fc.bigInt({ min: -(2n ** 54n), max: 2n ** 54n }).map(String),
  fc
    .tuple(fc.constantFrom("", "-"), fc.bigInt({ min: 2n ** 53n + 1n, max: 10n ** 16n - 1n }))
    .map(([sign, n]) => `${sign}${n}`),
  fc.bigInt({ min: -(2n ** 70n), max: 2n ** 70n }).map(String),
  fc.bigInt({ min: 10n ** 308n, max: 10n ** 330n }).map(String),
  fc.double({ noNaN: true, noDefaultInfinity: true }).map((n) => JSON.stringify(n)),
  fc
    .tuple(fc.bigInt({ min: -(2n ** 60n), max: 2n ** 60n }), fc.constantFrom("e", "E", "e+", "e-"))
    .map(([n, e]) => `${n}${e}${String(Number(n % 30n) + 30)}`),
  fc.constant("-0"),
)

/** A string literal whose text holds what the scan looks for: digits, separators, escapes. */
const stringLiteral = fc
  .string({
    unit: fc.oneof(
      fc.constantFrom("[", ":", ",", '"', "\\", " ", "\n", "-", "é", "\u2028"),
      fc.bigInt({ min: 0n, max: 2n ** 64n }).map(String),
      fc.string({ maxLength: 2 }),
    ),
    maxLength: 6,
  })
  .map((text) => JSON.stringify(text))

const whitespace = fc.string({ unit: fc.constantFrom(" ", "\t", "\n", "\r"), maxLength: 2 })

/** A JSON text with whitespace between its tokens. */
const jsonText: fc.Arbitrary<string> = fc
  .letrec<{ value: string }>((tie) => ({
    value: fc.oneof(
      { depthSize: "small", maxDepth: 5, withCrossShrink: true },
      numberLiteral,
      stringLiteral,
      fc.constantFrom("true", "false", "null"),
      fc
        .array(fc.tuple(whitespace, tie("value"), whitespace), { maxLength: 4 })
        .map((items) => `[${items.map((parts) => parts.join("")).join(",")}]`),
      fc
        .array(
          fc.tuple(fc.oneof(stringLiteral, fc.constant('"__proto__"')), whitespace, tie("value")),
          {
            maxLength: 4,
          },
        )
        .map(
          (entries) => `{${entries.map(([key, gap, value]) => `${key}:${gap}${value}`).join(",")}}`,
        ),
    ),
  }))
  .value.chain((value) => fc.tuple(whitespace, whitespace).map(([a, b]) => `${a}${value}${b}`))

/** A text that is JSON no more, or by chance still: a character dropped, added or cut off. */
const brokenText = fc
  .tuple(
    jsonText,
    fc.nat(),
    fc.constantFrom("", '"', "\\", ",", ":", "[", "]", "{", "}", "1", "-", ".", "e", " ", "x"),
    fc.constantFrom("replace", "insert", "cut"),
  )
  .map(([text, at, char, edit]) => {
    const i = text.length === 0 ? 0 : at % text.length
    if (edit === "cut") return text.slice(0, i)
    return `${text.slice(0, i)}${char}${text.slice(edit === "replace" ? i + 1 : i)}`
  })

describe("parseJson reads any text as the reviver did", () => {
  it("every JSON text", () => {
    fc.assert(fc.property(jsonText, expectAsOracle), { numRuns: 1000 })
  })

  it("a text broken in one place", () => {
    fc.assert(fc.property(brokenText, expectAsOracle), { numRuns: 1000 })
  })
})
