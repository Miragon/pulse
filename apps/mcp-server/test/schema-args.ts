import { INSTANCE_KEY } from "./engine-goldens/c8-cluster-world.js"

/** An input schema as tools/list sends it, as far as a valid argument reads it. */
export interface JsonSchema {
  type?: string
  enum?: readonly unknown[]
  pattern?: string
  exclusiveMinimum?: number
  minimum?: number
  items?: JsonSchema
  properties?: Record<string, JsonSchema>
  required?: readonly string[]
}

/** A value `schema` takes; `key` names an instance by the cluster world's key. */
function valueOf(schema: JsonSchema, key: string): unknown {
  if (schema.enum !== undefined) return schema.enum[0]
  switch (schema.type) {
    case "string":
      return /processInstanceIds?$/.test(key) ? INSTANCE_KEY : "pulse-order"
    case "integer":
    case "number":
      return schema.minimum ?? (schema.exclusiveMinimum ?? 0) + 1
    case "boolean":
      return true
    case "array":
      return [valueOf(schema.items ?? {}, key)]
    case "object":
      return requiredOf(schema)
    default:
      return "pulse-order"
  }
}

/**
 * The required properties of an object schema, each with a value it takes: arguments valid by a
 * tool's own input schema (dialect-refusal.e2e.test.ts).
 */
export function requiredOf(schema: JsonSchema): Record<string, unknown> {
  return Object.fromEntries(
    (schema.required ?? []).map((key) => [key, valueOf(schema.properties?.[key] ?? {}, key)]),
  )
}
