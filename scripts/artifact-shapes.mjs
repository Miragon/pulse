// @ts-check

/**
 * The JSON shapes scripts/artifact-tools.mjs holds a Claude artifact's recordings to: a recorded
 * answer's key paths and types against its tool's output golden, and a recorded call's arguments
 * against its tool's input schema (the root has no JSON Schema validator).
 */

/** The words of a key path a golden lacks, with what may cause it. */
export const LACKS =
  "which the output golden lacks: an extra or renamed key, or a map for DATA_KEYED_MAPS"

const typeOf = (value) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value)

/** A value's JSON type; a lower-bound count `{ atLeast: n }` is a number: history may cut any. */
function shapeTypeOf(value) {
  const lowerBound = typeof value?.atLeast === "number" && Object.keys(value).length === 1
  return lowerBound ? "number" : typeOf(value)
}

/** Each key path's JSON types, elements under `[]`, a listed map's values under `*`. */
export function shapeOf(value, maps = [], at = "", shape = new Map()) {
  const type = shapeTypeOf(value)
  shape.set(at, (shape.get(at) ?? new Set()).add(type))
  if (type === "array") value.forEach((each) => shapeOf(each, maps, `${at}[]`, shape))
  if (type !== "object") return shape
  const prefix = at ? `${at}.` : ""
  const mapped = maps.includes(at)
  for (const [key, child] of Object.entries(value)) {
    shapeOf(child, maps, prefix + (mapped ? "*" : key), shape)
  }
  return shape
}

/**
 * What of the `recorded` shape the `golden` lacks, a path or a type. Null matches either side, and
 * below a path the golden lacks, saw only null or only empty, it tells nothing.
 */
export function shapeFindings(recorded, golden) {
  const known = (at) => [...(golden.get(at) ?? [])].filter((type) => type !== "null")
  const findings = []
  for (const [at, types] of recorded) {
    if (!golden.has(at)) {
      const parent = at.slice(0, Math.max(at.lastIndexOf("."), 0))
      const open = /(\[\]|\.\*)$/.test(at) || known(parent).length === 0
      if (!open) findings.push(`holds ${at}, ${LACKS}`)
      continue
    }
    const wrong = [...types].filter((type) => type !== "null" && !known(at).includes(type))
    if (known(at).length > 0 && wrong.length > 0) {
      findings.push(
        `holds ${at || "the answer itself"} as ${wrong.join(" or ")}, where the output golden ` +
          `holds ${known(at).join(" or ")}`,
      )
    }
  }
  return findings
}

/**
 * What `args` breaks of its tool's input `schema`: a required key, strict input, a JSON type or an
 * enum, but `engine`'s, which lists the golden's profiles. The root has no JSON Schema validator.
 */
export function argumentFindings(args, { properties = {}, required = [] }) {
  if (typeOf(args) !== "object") return [`arguments are ${typeOf(args)}, not an object`]
  const findings = required
    .filter((key) => !Object.hasOwn(args, key))
    .map((key) => `lacks the required ${key}`)
  for (const [key, value] of Object.entries(args)) {
    const finding = argumentFinding(key, value, properties)
    if (finding !== undefined) findings.push(finding)
  }
  return findings
}

/** What one argument breaks of its property's schema; undefined where it takes it. */
function argumentFinding(key, value, properties) {
  if (!Object.hasOwn(properties, key)) {
    return `passes ${key}, which the input schema does not take (strict input)`
  }
  const { type = [], enum: enums } = properties[key]
  const types = [type].flat()
  const own = [typeOf(value), Number.isInteger(value) && "integer"]
  if (types.length > 0 && !types.some((each) => own.includes(each))) {
    return `passes ${key} as ${own[0]}, where the schema takes ${types.join(" or ")}`
  }
  if (enums && key !== "engine" && !enums.includes(value)) {
    return `passes ${key} ${JSON.stringify(value)}, not one of ${JSON.stringify(enums)}`
  }
  return undefined
}
