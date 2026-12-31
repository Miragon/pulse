/**
 * A variable's value as a Camunda 8 cluster states it: a JSON text of its own inside the answer,
 * read losslessly as the answers of a Camunda 7 engine are, an integer beyond 2^53 a bigint, which
 * prints digit for digit. A text that is no JSON throws.
 */

import { parseJson } from "@miragon/pulse-http"

export function valueOf(text: string): unknown {
  return parseJson(text, "bigint")
}
