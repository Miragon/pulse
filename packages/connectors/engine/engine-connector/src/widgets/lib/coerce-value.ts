/**
 * `undefined` means invalid: callers show an error, so a typo never reaches the engine
 * mistyped. Json/Object stay strings (a parsed object is a 400); dates follow `toEngineDate`; a
 * Long beyond 2^53 is its digits as a string (#605).
 */

function coerceBoolean(raw: string): unknown {
  if (raw === "true") return true
  if (raw === "false") return false
  return undefined
}

const WHOLE_NUMBER = /^-?\d+$/

/**
 * A Long's range, the engine's int64. engine-core's `ValueKinds`, c7-core and c8-core hold it too,
 * but a connector's widgets import none of them (dependency-cruiser's
 * connector-widgets-are-browser-code, and engine-core-consumers for engine-core).
 */
const LONG_RANGE = { min: -(2n ** 63n), max: 2n ** 63n - 1n }

/** A Long's bounds as a refusal names them: the digits as they are typed. */
export const LONG_BOUNDS = { min: LONG_RANGE.min.toString(), max: LONG_RANGE.max.toString() }

const isLong = (value: bigint) => value >= LONG_RANGE.min && value <= LONG_RANGE.max

/** A whole number beyond a Long's range, which a form words apart from a value of another kind. */
export function isBeyondLong(raw: string, type?: string): boolean {
  return type === "Long" && WHOLE_NUMBER.test(raw) && !isLong(BigInt(raw))
}

function coerceInteger(raw: string): unknown {
  if (!WHOLE_NUMBER.test(raw)) return undefined
  const num = Number(raw)
  // Beyond 2^53 `Number()` silently rounds; refuse instead of writing a corrupted value.
  return Number.isSafeInteger(num) ? num : undefined
}

/**
 * Within 2^53 a number; beyond it, up to a Long's range, its digits as a string, the form the tools
 * take a Long in and the reads return it in, since `Number()` would round them silently.
 */
function coerceLong(raw: string): unknown {
  if (!WHOLE_NUMBER.test(raw)) return undefined
  const value = BigInt(raw)
  if (!isLong(value)) return undefined
  const num = Number(value)
  return Number.isSafeInteger(num) ? num : value.toString()
}

function coerceDouble(raw: string): unknown {
  const num = Number(raw)
  return Number.isFinite(num) ? num : undefined
}

function coerceJson(raw: string): unknown {
  try {
    JSON.parse(raw)
    return raw
  } catch {
    return undefined
  }
}

/** A local time without offset would mean the engine's zone. */
const ISO_DATE =
  /^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d{1,9})?)?(?:[Zz]|[+-]\d{2}(?::?\d{2})?))?$/

function coerceDate(raw: string): unknown {
  const value = raw.trim()
  return ISO_DATE.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined
}

const COERCERS: Record<string, (raw: string) => unknown> = {
  Boolean: coerceBoolean,
  Long: coerceLong,
  Integer: coerceInteger,
  Double: coerceDouble,
  Json: coerceJson,
  Object: coerceJson,
  Date: coerceDate,
}

export function coerceValue(raw: string, type?: string): unknown {
  if (raw === "") return ""
  if (!type) return raw
  const coerce = COERCERS[type]
  return coerce ? coerce(raw) : raw
}

/** Binary values have no text form; a Java-serialized Object is opaque bytes. */
export function isEditableVariable(variable: {
  type?: string
  valueInfo?: Record<string, unknown>
  truncated?: true
}): boolean {
  // A cluster's cut value is its start alone: written back, it would cut the variable (#842 S9).
  if (variable.truncated === true) return false
  if (variable.type === "File" || variable.type === "Bytes") return false
  if (variable.type === "Object") {
    return variable.valueInfo?.serializationDataFormat === "application/json"
  }
  return true
}
