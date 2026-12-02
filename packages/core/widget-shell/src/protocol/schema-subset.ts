/**
 * The subset of JSON Schema a copy's recording is checked on (`toolCallFindings` of `./testing`),
 * in one place for the check and for what a recording keeps of a server's schemas
 * (`recordedToolList`): the keywords the check holds a value to, and those below which it checks
 * nothing, since each could take a value or a key the subset would refuse. The repository holds no
 * JSON Schema validator.
 */
import type { ListedSchema } from "./recording-format.js"

/** The keywords the check holds a value to, by key paths and JSON types. */
const SUBSET_KEYWORDS: readonly string[] = [
  "type",
  "enum",
  "const",
  "properties",
  "additionalProperties",
  "required",
  "items",
  "anyOf",
  "oneOf",
]

/**
 * The keywords below which the check checks nothing: a reference, a combination or a condition, a
 * tuple's elements, and every keyword that takes a key beside `properties`.
 */
export const BEYOND_SUBSET: readonly string[] = [
  "$ref",
  "$dynamicRef",
  "$recursiveRef",
  "allOf",
  "not",
  "if",
  "prefixItems",
  "patternProperties",
  "dependentSchemas",
  "dependencies",
  "unevaluatedProperties",
]

/** The kept keywords whose value is no schema: kept as the server listed it. */
const VALUES = new Set([
  "type",
  "enum",
  "const",
  "required",
  "$ref",
  "$dynamicRef",
  "$recursiveRef",
])
/** The kept keywords whose value maps a key to a schema (or, in `dependencies`, to key names). */
const MAPS = new Set(["properties", "patternProperties", "dependentSchemas", "dependencies"])
const KEPT = new Set([...SUBSET_KEYWORDS, ...BEYOND_SUBSET])

const isSchema = (value: unknown): value is ListedSchema =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** `value`, a schema cut as `subsetSchema` cuts one; anything else as it is (`true`, a name). */
function cut(value: unknown): unknown {
  if (!isSchema(value)) return value
  const kept = Object.entries(value)
    .filter(([key]) => KEPT.has(key))
    .map(([key, child]): [string, unknown] => {
      if (VALUES.has(key)) return [key, child]
      if (MAPS.has(key) && isSchema(child)) {
        return [
          key,
          Object.fromEntries(Object.entries(child).map(([name, each]) => [name, cut(each)])),
        ]
      }
      return [key, Array.isArray(child) ? child.map(cut) : cut(child)]
    })
  return Object.fromEntries(kept)
}

/**
 * `schema` with only what the check reads, at every depth: the keywords of SUBSET_KEYWORDS and of
 * BEYOND_SUBSET (a reference as its pointer, the definitions it points to dropped, since the check
 * stops there). Titles, descriptions, examples, defaults, formats and bounds go: free text and
 * values a server wrote, which the check never reads and a recording would keep for nothing.
 */
export function subsetSchema(schema: ListedSchema): ListedSchema {
  return cut(schema) as ListedSchema
}
