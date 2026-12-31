/**
 * A value an engine's answer holds as JSON text (a Camunda 8 variable's `value`), read for the
 * model by the transport's own lossless parse (`parseJson` of @miragon/pulse-http): an integer
 * beyond 2^53 keeps its digits as a string, the form the instructions give such a number in
 * (`VARIABLE_INPUT_RULE`), at any depth; every other value as `JSON.parse` reads it. Such a parse
 * changes the value, a number read as a string, which `changedByParse` tells (#919). It stands here
 * because the transport is imported where engine requests are sent alone, so a
 * cluster's values are read by it (cluster-inspection.ts) and the rule keeps one home.
 */

import { parseJson } from "@miragon/pulse-http"

/** `JSON.parse` of `text`, each integer beyond 2^53 its digits; throws like `JSON.parse`. */
export const parseExactJson = (text: string): unknown => parseJson(text, "string")

/**
 * Whether `parseExactJson` reads `text` as another value than its JSON holds: an integer beyond
 * 2^53 in it, at any depth, outside its strings. False for a text that is no JSON.
 */
export function changedByParse(text: string): boolean {
  try {
    return JSON.stringify(parseExactJson(text)) !== JSON.stringify(parseJson(text, "raw"))
  } catch {
    return false
  }
}
