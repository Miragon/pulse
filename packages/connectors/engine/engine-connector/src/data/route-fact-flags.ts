/**
 * The facts of the cockpit's routes (routes.ts) that say a count is a lower bound: a Camunda 8
 * cluster's, beside the count it flags, none where the count is exact, as every Camunda 7 count is.
 */

import type { EngineHealthData } from "../view-models.js"

/** A route's facts: what the model reads of its view. */
type Facts = Record<string, unknown>

/**
 * A count the health says is a lower bound (a Camunda 8 cluster's, its `atLeast`), as a fact of
 * its own beside it; none where it is exact, as every Camunda 7 count is.
 */
export function atLeastFact(
  atLeast: EngineHealthData["summary"]["atLeast"],
  count: NonNullable<EngineHealthData["summary"]["atLeast"]>[number],
  fact: string,
): Facts {
  return atLeast?.includes(count) === true ? { [fact]: true } : {}
}

/** A flag a view model sets (a cluster's lower bound, say) as a fact; none where it is unset. */
export function flagFact(flag: true | undefined, fact: string): Facts {
  return flag === true ? { [fact]: true } : {}
}
