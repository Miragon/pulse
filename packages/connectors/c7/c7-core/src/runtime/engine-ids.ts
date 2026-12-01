/**
 * The one engine id rule of the Camunda 7 REST family: an id the engine assigns (an instance's,
 * an incident's, a batch's, a definition's `order:3:1f2…`) is a letter, a digit or an underscore,
 * then word characters, dots, colons and hyphens. Anything else would change the path or the
 * query it is sent in, so it is refused before a request leaves. A key and a version's id, which
 * begins with its key, hold a BPMN id, an XML name whose letters may be of any script
 * (`antrag_prüfen`, `antrag_prüfen:1:1f2…`): the rule of a definition admits letters, digits and
 * marks of every script besides, none of which changes a path or a query either, since the
 * transport encodes them. Pure.
 */

import { RuntimeError } from "@miragon/pulse-engine-core"

const ENGINE_ID = /^[A-Za-z0-9_][\w.:-]*$/

const DEFINITION_ID = /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_.:-]*$/u

/** `value` where its rule accepts it; otherwise a `RuntimeError("misconfigured")` that names it. */
function accepted(value: string, acceptable: boolean): string {
  if (!acceptable) {
    throw new RuntimeError("misconfigured", `"${value}" as an identifier is not accepted`)
  }
  return value
}

/** True for a value the engine could have assigned as an id. */
export function isEngineId(value: string): boolean {
  return ENGINE_ID.test(value)
}

/**
 * `value` when it is an engine id; otherwise a `RuntimeError("misconfigured")` that names it,
 * since a read of the engine contract got an id no engine assigns.
 */
export function engineIdOf(value: string): string {
  return accepted(value, isEngineId(value))
}

/** True for a key or a version's id: an engine id whose letters may be of any script. */
export function isDefinitionId(value: string): boolean {
  return DEFINITION_ID.test(value)
}

/**
 * `value` when it is a key or a version's id (`isDefinitionId`); otherwise a
 * `RuntimeError("misconfigured")` that names it, as `engineIdOf` fails.
 */
export function definitionIdOf(value: string): string {
  return accepted(value, isDefinitionId(value))
}
