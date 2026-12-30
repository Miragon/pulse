/**
 * `engine_get_process_instance_variables` on a Camunda 8 cluster (#841 M3): an instance's own
 * variables with the keys of Camunda 7's answer but `valueInfo`, which a cluster does not store,
 * `{ name: { type, value } }` as section 5 of #841 maps them (the tool's description says so), read
 * only through the engine contract of the call (`getInstanceVariables`, #841 M2), every failed read
 * the contract's tool error (`contractToolError`). Read anew each call, as the instance screen is:
 * no floor.
 *
 * - An id that is no cluster's key is refused before anything is read (`refuseForeignId`).
 * - The variables of its scope as the cluster stores them, by name, an ended instance's too, which
 *   Camunda 7's runtime read does not find; `type` null, since a cluster stores a value as JSON and
 *   no type (the instructions say so once), the value parsed from its JSON (`clusterValueOf`: an
 *   integer beyond 2^53 its digits, the cluster's JSON text beside it as `valueJson`, which
 *   `engine_change_variable` takes back unchanged, #919), cut past 2,000 characters as Camunda
 *   7's answer cuts (`truncated`, `valueLength`); one the cluster cut to its preview marked
 *   `truncated`, a string its own characters.
 * - With `variableName` that one alone and whole; a name its scope lacks is refused with Camunda
 *   7's words, which name the call that lists them all.
 * - An instance the cluster does not know is a NOT_FOUND that says the cluster answers as exported
 *   and which call finds an instance by its business key.
 */

import { InstanceId } from "@miragon/pulse-engine-core"
import { AS_EXPORTED, WorkflowToolError } from "../lib/core-adapter/workflow-errors.js"
import { type ClusterValue, clusterValueOf } from "../lib/engine/cluster-inspection.js"
import { refuseForeignId } from "../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import { unknownVariable } from "../lib/mcp/variable-truncation.js"

/** The tool's arguments: the instance, and the one variable to read whole. */
export interface InstanceVariablesArgs {
  readonly processInstanceId: string
  readonly variableName?: string
}

/** A variable as the model reads Camunda 7's: no type on a cluster, its value, a cut marked. */
type ModelVariable = { readonly type: null } & ClusterValue

/** Where an instance the cluster does not know may be found instead. */
const FIND_IT = "engine_get_screen with screen find takes its business key."

/** The refusal of an instance the cluster does not know, running or ended. */
function unknownInstance(id: string, engineId: string): WorkflowToolError {
  return new WorkflowToolError(
    "NOT_FOUND",
    `Process instance ${id} does not exist, neither running nor ended (engine ${engineId}). ` +
      `${AS_EXPORTED} ${FIND_IT}`,
  )
}

/** The variables of the instance `args` name on the cluster `engine`, as the model reads them. */
export async function clusterVariablesForModel(
  engine: ResolvedContractEngine,
  { processInstanceId, variableName }: InstanceVariablesArgs,
): Promise<Record<string, ModelVariable>> {
  refuseForeignId(engine, "instance", processInstanceId)
  let variables
  try {
    variables = await runtimeOf(engine).getInstanceVariables(
      InstanceId(processInstanceId),
      variableName,
    )
  } catch (error) {
    throw contractToolError(error)
  }
  if (variables === undefined) throw unknownInstance(processInstanceId, engine.engineId)
  if (variableName !== undefined && variables.length === 0) throw unknownVariable(variableName)
  const whole = variableName !== undefined
  return Object.fromEntries(
    [...variables]
      .sort((left, right) => (left.name < right.name ? -1 : 1))
      .map((variable) => [variable.name, { type: null, ...clusterValueOf(variable, whole) }]),
  )
}
