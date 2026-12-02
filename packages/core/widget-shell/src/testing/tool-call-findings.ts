/**
 * A recorded call held to its tool as the server lists it (`toolCallFindings`), on a documented
 * subset of JSON Schema, key paths and JSON types, since the repository holds no JSON Schema
 * validator. It checks that the tool is marked read-only, the call's arguments against the tool's
 * input schema and its answer against its output schema, where the server gives one:
 *
 * - `type`, a name or a list, a whole number also an `integer`; `enum` and `const`, which a
 *   recording's placeholder of free text it left out passes in an answer;
 * - an object's `properties`, and a key the object's `properties` do not name: a recording holds
 *   only the arguments the page passes and the key paths it reads, so such a key is one the server
 *   may ignore or drop, whether the object is closed (`additionalProperties: false`) or left open;
 *   a map's values under `additionalProperties` as a schema; and on the arguments `required`;
 * - an array's elements under `items`, one schema;
 * - `anyOf` and `oneOf` as the union of their branches (that `oneOf` takes exactly one is not
 *   held).
 *
 * Below anything else it checks nothing: `$ref` and `$defs`, `allOf`, `not`, `if`, `prefixItems`,
 * `patternProperties`, `dependentSchemas`, `unevaluatedProperties` (BEYOND_SUBSET), a schema of
 * `true` or one that names no type, enum, const, property or item, and every bound (`minimum`,
 * `maxLength`, `pattern`, `format`, `minItems` …). An answer's `required` keys are not held: a
 * recording keeps only the fields the page reads. And `readOnlyHint` is the server's own claim,
 * which MCP calls untrusted: a tool that says it only reads and writes is not caught.
 */
import { isLeftOutText } from "../protocol/left-out-text.js"
import type { ListedSchema, ListedTool, RecordedToolCall } from "../protocol/recording-format.js"
import { BEYOND_SUBSET } from "../protocol/schema-subset.js"
import { decodeToolResult, type ToolResult } from "../protocol/tool-result.js"

/** Which side of a call a value is held on, with its words. */
interface Side {
  /** The schema's name in a line. */
  readonly schema: string
  /** Whether an object's `required` keys are held: the arguments only. */
  readonly required: boolean
  /** Whether a placeholder of left-out text takes any `enum` or `const`: the answers only. */
  readonly leftOut: boolean
  /** The words of the value at a path, before what is wrong with it. */
  readonly holds: (at: string) => string
  /** The words of a key at a path that no property names, the object closed. */
  readonly closed: (at: string) => string
  /** The words of a key at a path that no property names, the object left open. */
  readonly unnamed: (at: string) => string
}

const INPUT: Side = {
  schema: "the input schema",
  required: true,
  leftOut: false,
  holds: (at) => `passes ${at === "" ? "its arguments" : at}`,
  closed: (at) =>
    `passes ${at}, which the input schema does not take (additionalProperties: false)`,
  unnamed: (at) =>
    `passes ${at}, which the input schema does not name, so the server may ignore it`,
}

const OUTPUT: Side = {
  schema: "the output schema",
  required: false,
  leftOut: true,
  holds: (at) => (at === "" ? "answers" : `answers with ${at}`),
  closed: (at) =>
    `answers with ${at}, which the output schema does not name (additionalProperties: false)`,
  unnamed: (at) =>
    `answers with ${at}, which the output schema does not name, so the server may drop it`,
}

/** The keywords that say what a value is beside a union; a schema of none of them takes anything. */
const SAYING = ["type", "enum", "const", "properties", "additionalProperties", "items"]
/** The keywords that constrain a value: a schema of none of them, `{}` say, takes anything. */
const CONSTRAINING = [...SAYING, "required", "anyOf", "oneOf", ...BEYOND_SUBSET]
/** What a key takes in an object whose `properties` do not name it, the object left open. */
const UNNAMED = Symbol("unnamed")

const isSchema = (value: unknown): value is ListedSchema =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** A value's JSON type as JSON Schema names it. */
function jsonTypeOf(value: unknown): string {
  if (value === null) return "null"
  return Array.isArray(value) ? "array" : typeof value
}

/**
 * The branches `schema` allows, `anyOf` and `oneOf` read as their union; null where the subset
 * checks nothing below it: a keyword of BEYOND_SUBSET, no schema object, one that says nothing,
 * or a union beside keywords of its own.
 */
function branchesOf(schema: unknown): ListedSchema[] | null {
  if (!isSchema(schema) || BEYOND_SUBSET.some((key) => key in schema)) return null
  const union = [schema.anyOf, schema.oneOf].filter(Array.isArray).flat() as unknown[]
  const says = SAYING.some((key) => key in schema)
  if (union.length === 0) return says ? [schema] : null
  if (says) return null
  const branches = union.map(branchesOf)
  return branches.includes(null) ? null : (branches.flat() as ListedSchema[])
}

/** The JSON types `branch` takes; undefined where it names none, so takes every type. */
function typesOf(branch: ListedSchema): string[] | undefined {
  const { type } = branch
  if (typeof type === "string") return [type]
  return Array.isArray(type) ? type.filter((each) => typeof each === "string") : undefined
}

/** Whether `branch` takes `value`'s JSON type, a whole number as an `integer` too. */
function takesType(branch: ListedSchema, value: unknown): boolean {
  const types = typesOf(branch)
  if (types === undefined) return true
  const type = jsonTypeOf(value)
  if (types.includes(type)) return true
  return type === "number" && Number.isInteger(value) && types.includes("integer")
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Whether the `const` and the `enum` of `branch`, where it has them, take `value`, on `side`: in an
 * answer a recording's placeholder of free text takes them, since it replaced what the server sent.
 */
function takesValue(branch: ListedSchema, value: unknown, side: Side): boolean {
  if (side.leftOut && typeof value === "string" && isLeftOutText(value)) return true
  if ("const" in branch && !same(branch.const, value)) return false
  return !Array.isArray(branch.enum) || branch.enum.some((each) => same(each, value))
}

/** The values the `const` and the `enum` of `branches` name, for a line. */
const valuesOf = (branches: readonly ListedSchema[]) =>
  branches.flatMap((branch) => [
    ...("const" in branch ? [branch.const] : []),
    ...(Array.isArray(branch.enum) ? (branch.enum as unknown[]) : []),
  ])

/**
 * What `value`, at path `at` on `side`, breaks of `schema`, one line each: its JSON type, its
 * value outside an enum or a const, and below it what its keys or elements break.
 */
function valueFindings(value: unknown, schema: unknown, side: Side, at = ""): string[] {
  const branches = branchesOf(schema)
  if (branches === null) return []
  const typed = branches.filter((branch) => takesType(branch, value))
  if (typed.length === 0) {
    const types = [...new Set(branches.flatMap((branch) => typesOf(branch) ?? []))]
    return [
      `${side.holds(at)} as ${jsonTypeOf(value)}, where ${side.schema} takes ${types.join(" or ")}`,
    ]
  }
  const fitting = typed.filter((branch) => takesValue(branch, value, side))
  if (fitting.length === 0) {
    return [
      `${side.holds(at)} ${JSON.stringify(value)}, not one of ${JSON.stringify(valuesOf(typed))}`,
    ]
  }
  if (Array.isArray(value)) return elementFindings(value, fitting, side, at)
  return isSchema(value) ? objectFindings(value, fitting, side, at) : []
}

/** What each element of `value` breaks of the branches' `items`; nothing where one names none. */
function elementFindings(
  value: readonly unknown[],
  branches: readonly ListedSchema[],
  side: Side,
  at: string,
): string[] {
  if (!branches.every((branch) => isSchema(branch.items))) return []
  const items = { anyOf: branches.map((branch) => branch.items) }
  return value.flatMap((each) => valueFindings(each, items, side, `${at}[]`))
}

/** Whether `schema` constrains a value: `{}`, a schema of a title alone, or `true` takes any. */
const constrains = (schema: unknown) =>
  isSchema(schema) && CONSTRAINING.some((key) => Object.hasOwn(schema, key))

/**
 * The schema a key takes under `branch`: its property's; else `additionalProperties` where it
 * closes the object (`false`) or gives a map's values a schema; else UNNAMED where the branch names
 * `properties` and leaves the object open, a key the server does not promise; else `true`, any
 * key of an object that names none.
 */
function keySchemaOf(branch: ListedSchema, key: string): unknown {
  const properties = isSchema(branch.properties) ? branch.properties : undefined
  if (properties !== undefined && Object.hasOwn(properties, key)) return properties[key]
  const rest = branch.additionalProperties
  if (rest === false || constrains(rest)) return rest
  return properties === undefined ? true : UNNAMED
}

/** Each key every branch requires that `value` lacks. */
function requiredFindings(
  value: Readonly<Record<string, unknown>>,
  branches: readonly ListedSchema[],
  at: string,
): string[] {
  const [first = [], ...rest] = branches.map((branch) =>
    Array.isArray(branch.required) ? (branch.required as unknown[]) : [],
  )
  return first
    .filter((key): key is string => typeof key === "string" && !Object.hasOwn(value, key))
    .filter((key) => rest.every((required) => required.includes(key)))
    .map((key) => `lacks the required ${at === "" ? key : `${at}.${key}`}`)
}

/**
 * What the keys of `value` break of the branches: one no branch names, the object closed or left
 * open, or one's own schema; nothing of a key a branch takes whatever it is.
 */
function objectFindings(
  value: Readonly<Record<string, unknown>>,
  branches: readonly ListedSchema[],
  side: Side,
  at: string,
): string[] {
  const findings = side.required ? requiredFindings(value, branches, at) : []
  for (const [key, child] of Object.entries(value)) {
    const path = at === "" ? key : `${at}.${key}`
    const schemas = branches.map((branch) => keySchemaOf(branch, key))
    if (schemas.includes(true)) continue
    const anyOf = schemas.filter((schema) => schema !== false && schema !== UNNAMED)
    if (anyOf.length > 0) findings.push(...valueFindings(child, { anyOf }, side, path))
    else findings.push(schemas.includes(UNNAMED) ? side.unnamed(path) : side.closed(path))
  }
  return findings
}

/** The answer of `result` a page reads, as `decodeToolResult` gives it; none for an empty one. */
function answerOf(result: ToolResult): { readonly answer: unknown } | undefined {
  const text = result.content?.some((part) => typeof part.text === "string") === true
  if (result.structuredContent == null && !text) return undefined
  return { answer: decodeToolResult(result) }
}

/**
 * What `call` breaks of `tool` as its server lists it, one line each, to read after the tool's
 * name: a tool not marked read-only (`readOnlyHint: true`), arguments its input schema refuses and
 * an answer its output schema refuses (an error answer aside), on the subset this module's head
 * names. None for a call the listing takes, or one the subset cannot judge.
 */
export function toolCallFindings(
  call: Pick<RecordedToolCall, "arguments" | "result">,
  tool: ListedTool,
): string[] {
  const findings: string[] = []
  if (tool.annotations?.readOnlyHint !== true) {
    findings.push(
      "is not marked read-only (readOnlyHint: true), and a page calls only tools that read",
    )
  }
  findings.push(...valueFindings(call.arguments, tool.inputSchema, INPUT))
  const answered = call.result.isError === true ? undefined : answerOf(call.result)
  if (tool.outputSchema !== undefined && answered !== undefined) {
    findings.push(...valueFindings(answered.answer, tool.outputSchema, OUTPUT))
  }
  return [...new Set(findings)]
}
