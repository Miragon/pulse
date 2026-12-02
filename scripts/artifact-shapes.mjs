// @ts-check

/**
 * The JSON shapes scripts/artifact-tools.mjs holds a Claude artifact's recordings to: a recorded
 * answer's key paths and types against its tool's output golden, an answer the server gave in
 * another world, so held by its shape rather than a schema. A recorded call's arguments are held
 * to its tool's input schema by widget-shell's `toolCallFindings` (`./testing`), the rule a copy's
 * own tests hold its recordings to (`recordingFindings`).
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
