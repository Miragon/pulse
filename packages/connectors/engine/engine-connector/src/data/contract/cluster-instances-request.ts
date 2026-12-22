/**
 * The request of the cockpit's instance list through the shared screens' list (#767 C3, #980): what
 * a cluster's list, or a Camunda 7 engine's by an exact business key or variable conditions, cannot
 * answer is refused before anything is read; the scope, the one whole business key, the conditions
 * and the cursor it asks for; and the filters its page echoes.
 */

import { RuntimeError } from "@miragon/pulse-engine-core"
import type { InstanceScopeCode, VariableConditionData } from "@miragon/pulse-screens"
import { InstanceList } from "@miragon/pulse-screens/builder"
import type { ProcessInstancesFeedArgs } from "../../feed-contracts.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import type { ProcessInstancesData } from "../../view-models.js"

/** The scopes the cockpit's list reads on a cluster: its All chip's and its With incident chip's. */
export type ListedScope = Extract<InstanceScopeCode, "running" | "withIncident">

/**
 * The refusal of what the list of `engine` cannot answer, a cluster's or a Camunda 7 engine's list
 * by an exact business key or variable conditions: no retry changes it.
 */
function refusal(engine: RuntimeEngine, what: string): RuntimeError {
  const subject =
    "client" in engine
      ? `A list by an exact business key or variable conditions on engine "${engine.engineId}"`
      : `Engine "${engine.engineId}" is a Camunda 8 cluster, which`
  return new RuntimeError("unsupported", `${subject} ${what}.`)
}

/**
 * The one whole business key the list matches: the exact key, the search's, or both where they
 * name the same; refused where they name two.
 */
function businessKeyOf(
  engine: RuntimeEngine,
  { businessKey, search }: { businessKey?: string | undefined; search?: string | undefined },
): string | undefined {
  if (businessKey !== undefined && search !== undefined && search !== businessKey) {
    throw refusal(engine, "matches one whole business key: search for it or name it as businessKey")
  }
  return businessKey ?? search
}

const PAGE = String(InstanceList.PAGE_SIZE)

/** Refuses what the cluster cannot answer, before anything is read. */
export function refuseUnanswerable(engine: RuntimeEngine, args: ProcessInstancesFeedArgs) {
  if (args.businessKeyLike !== undefined) {
    throw refusal(
      engine,
      "matches a business key whole, never a part of it: search for the whole key, without businessKeyLike",
    )
  }
  if (args.active !== undefined || args.suspended !== undefined) {
    throw refusal(
      engine,
      "lists its running instances without telling suspended ones apart: its list is read without active and suspended",
    )
  }
  if (args.firstResult !== undefined && (args.after !== undefined || args.firstResult > 0)) {
    throw refusal(
      engine,
      "pages its instances by the cursor of the page before: a later page is read with after, from the next of the page before, never with firstResult",
    )
  }
  if (args.maxResults !== undefined && args.maxResults !== InstanceList.PAGE_SIZE) {
    throw refusal(engine, `lists its instances ${PAGE} a page: maxResults is ${PAGE} or left out`)
  }
}

/** The list's question of the screens' builders, in their requests' key order (one floor). */
export interface ListRequest {
  readonly scope: ListedScope
  readonly businessKey: string | undefined
  readonly variables: readonly VariableConditionData[] | undefined
  readonly after: string | undefined
}

/** The filters the page answers, as it read them: the search, the exact key and the conditions. */
export function filtersOf(
  args: ProcessInstancesFeedArgs,
  search: string | undefined,
  variables: readonly VariableConditionData[] | undefined,
): ProcessInstancesData["filters"] {
  return {
    withIncidents: args.withIncidents,
    ...(search === undefined ? {} : { search }),
    ...(args.businessKey === undefined ? {} : { businessKey: args.businessKey }),
    ...(variables === undefined ? {} : { variables }),
  }
}

/** The list's request of `args`: its scope, exact business key, conditions and cursor, and its search. */
export function requestOf(engine: RuntimeEngine, args: ProcessInstancesFeedArgs) {
  const trimmed = args.search?.trim()
  const search = trimmed === "" ? undefined : trimmed
  const request: ListRequest = {
    scope: args.withIncidents === true ? "withIncident" : "running",
    businessKey: businessKeyOf(engine, { businessKey: args.businessKey, search }),
    variables: args.variables?.length === 0 ? undefined : args.variables,
    after: args.after,
  }
  return { request, search }
}
