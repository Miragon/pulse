/**
 * The engine variable a change of engine-core's `VariableChanges` writes on Camunda 7, the one rule
 * the C7 adapter's port applies and every surface that writes the same change is to apply (#842
 * S9): the new value is JSON text, read losslessly, so a number past 2^53 keeps every digit.
 *
 * - With a type (the one the variable has, which a caller keeps), the text must be a value of it:
 *   a String or Date a JSON string, an Integer, Short or Long a whole number, a Double any number,
 *   a Boolean true or false, a Json any JSON; null clears any of them. Pulse changes no variable of
 *   another type (an Object, Bytes, a File), whose value is no JSON it can check.
 * - Without one, the text types itself: a string a String, an object or array a Json, any other
 *   value by `autoTypedValue` (an Integer or Long, a Double, a Boolean, Null).
 *
 * A value Pulse cannot write is refused before any request, as `rejected`. Pure.
 */
import {
  RuntimeError,
  ValueKinds,
  type ValueKind,
  type VariableChange,
} from "@miragon/pulse-engine-core"
import { parseExact, rawJson } from "./raw-json.js"
import type { TypedValue } from "./types.js"
import { autoTypedValue, type EngineVariable, toEngineVariable } from "./variable-writes.js"

type EditorForm = (text: string) => unknown

const INTEGER_KINDS: ReadonlySet<ValueKind> = new Set<ValueKind>(["integer"])
const NUMBER_KINDS: ReadonlySet<ValueKind> = new Set<ValueKind>(["integer", "decimal"])

/** The JSON value of `text`, every integer past 2^53 kept as written; undefined for no JSON. */
function parsed(text: string): unknown {
  try {
    return parseExact(text)
  } catch {
    return undefined
  }
}

const textOf = (text: string): unknown => {
  const value = parsed(text)
  return typeof value === "string" ? value : undefined
}

const numberOf =
  (kinds: ReadonlySet<ValueKind>): EditorForm =>
  (text) =>
    kinds.has(ValueKinds.ofJson(text)) ? parsed(text) : undefined

const FORMS: ReadonlyMap<string, EditorForm> = new Map<string, EditorForm>([
  ["String", textOf],
  ["Short", numberOf(INTEGER_KINDS)],
  ["Integer", numberOf(INTEGER_KINDS)],
  ["Long", numberOf(INTEGER_KINDS)],
  ["Double", numberOf(NUMBER_KINDS)],
  ["Boolean", (text) => (text === "true" || text === "false" ? text === "true" : undefined)],
  ["Date", textOf],
  ["Json", (text) => (parsed(text) === undefined ? undefined : text)],
  ["Null", () => undefined],
])

function invalid(name: string, type: string): RuntimeError {
  return new RuntimeError("rejected", `The new value of ${name} is not a valid ${type}.`)
}

/** A value without a type, typed by its JSON. */
function inferred(name: string, text: string): TypedValue {
  const value = parsed(text)
  if (value === undefined) {
    throw new RuntimeError("rejected", `The new value of ${name} is not valid JSON.`)
  }
  const kind = ValueKinds.ofJson(text)
  if (kind === "string") {
    return { value, type: "String" }
  }
  if (kind === "json") {
    return { value: text, type: "Json" }
  }
  const typed = autoTypedValue(text)
  const finiteNumber = kind === "decimal" && Number.isFinite(Number(text))
  return finiteNumber && typed.type === "String" ? { value, type: "Double" } : typed
}

function typedValueOf(change: VariableChange): TypedValue {
  const text = change.valueJson.trim()
  if (change.type === undefined) {
    return inferred(change.name, text)
  }
  const form = FORMS.get(change.type)
  if (form === undefined) {
    throw new RuntimeError("rejected", `Pulse does not change variables of type ${change.type}.`)
  }
  const value = text === "null" ? null : form(text)
  if (value === undefined) {
    throw invalid(change.name, change.type)
  }
  return { value, type: change.type }
}

/**
 * The engine variable `change` writes, its value raw JSON where it is a whole number past 2^53, so
 * `JSON.stringify` (the SDK's body too) sends every digit. Throws `rejected` for a value it cannot
 * write.
 */
export function variableChangeBody(change: VariableChange): EngineVariable {
  const typed = typedValueOf(change)
  let body: EngineVariable
  try {
    body = toEngineVariable(change.name, typed)
  } catch {
    throw invalid(change.name, typed.type)
  }
  return typeof body.value === "bigint" ? { ...body, value: rawJson(body.value.toString()) } : body
}
