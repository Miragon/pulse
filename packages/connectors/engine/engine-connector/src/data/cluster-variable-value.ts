/**
 * A Camunda 8 cluster's variable value as the model reads it, in an instance's inspection (#841 M1)
 * and in its variables (M3): its JSON parsed, an integer beyond 2^53 its digits (`parseExactJson`),
 * a text that is no JSON as it is; cut past 2,000 characters as every variable read
 * (`truncated`, `valueLength`: a string's characters, any other value's JSON), unless read whole;
 * one the cluster cut to its preview marked `truncated` either way, its length unknown, a string
 * its own characters as far as the preview holds them whole, any other value its JSON's start.
 * Where the parse changed a whole value (a number past 2^53 read as a string, at any depth), the
 * cluster's JSON text stands beside it (`valueJson`, #919): a cluster keeps no type, so that text
 * alone tells a number from a string, and written back as it is, the cluster keeps the number.
 */

import type { Variable } from "@miragon/pulse-engine-core"
import { changedByParse, parseExactJson } from "../lib/engine/exact-json.js"
import { MAX_VARIABLE_VALUE_CHARS, truncateVariable } from "../lib/mcp/variable-truncation.js"

/** A value for the model: whole, or cut and marked, with its length where it is known. */
export interface ClusterValue {
  readonly value: unknown
  /** The cluster's JSON text, where the parse of a whole value changed it. */
  readonly valueJson?: string
  readonly truncated?: true
  readonly valueLength?: number
}

/** A value's JSON parsed, or the text as it is where it is no JSON or nests too deep to parse. */
function parsedOf(valueJson: string): unknown {
  try {
    return parseExactJson(valueJson)
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return valueJson
    throw error
  }
}

/** Where the escape at `at` of a JSON string's text ends (`\n`, `\"`, `é`). */
const escapeEnd = (text: string, at: number) => at + (text[at + 1] === "u" ? 6 : 2)

/**
 * The characters of a string the cluster cut to its preview (`"line one\nline t`): up to the last
 * escape the preview holds whole, or the preview as it is where it is no string's start.
 */
function previewOf(preview: string): string {
  if (!preview.startsWith('"')) return preview
  let end = 1
  while (end < preview.length && preview[end] !== '"') {
    const next = preview[end] === "\\" ? escapeEnd(preview, end) : end + 1
    if (next > preview.length) break
    end = next
  }
  const text = parsedOf(`${preview.slice(0, end)}"`)
  return typeof text === "string" ? text : preview
}

/** The value of `variable` for the model, cut past 2,000 characters unless `whole`. */
export function clusterValueOf({ valueJson, truncated }: Variable, whole = false): ClusterValue {
  if (truncated) {
    const preview = previewOf(valueJson)
    return { value: whole ? preview : preview.slice(0, MAX_VARIABLE_VALUE_CHARS), truncated: true }
  }
  const value = parsedOf(valueJson)
  const exact = changedByParse(valueJson) ? { valueJson } : {}
  if (whole) return { value, ...exact }
  if (typeof value === "string" && !("valueJson" in exact)) return truncateVariable({ value })
  if (valueJson.length <= MAX_VARIABLE_VALUE_CHARS) return { value, ...exact }
  return {
    value: valueJson.slice(0, MAX_VARIABLE_VALUE_CHARS),
    truncated: true,
    valueLength: valueJson.length,
  }
}
