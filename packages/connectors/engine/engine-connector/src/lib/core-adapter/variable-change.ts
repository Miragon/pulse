/**
 * The change of a variable on either dialect (S9 of #842, owner decisions W1 and W9), which
 * `engine_change_variable` runs, with engine-core's `VariableChanges` meaning: one variable of a
 * running instance, in its own scope, takes the JSON value given, every digit kept, and an unknown
 * or ended instance is refused.
 *
 * - Camunda 7: c7-core's `variableChangeBody` over the SDK, the rule the C7 adapter's port writes
 *   by, keeping the type the variable has where it has one, as the editors keep it (a new
 *   variable's, or one of type Null, comes from its JSON); a value that type cannot hold is
 *   refused, and so is a variable of a type Pulse changes none of. The instance is read first, as
 *   the cluster's is.
 * - Camunda 8: c8-core's `C8Commands` over the server's cluster wire (the backend's `commands`),
 *   sending the `operationReference` the registrar minted for the call, so the audit line and the
 *   cluster's records name the same number: the variable set in the instance's own scope
 *   (`local`), which a cluster keeps no type of.
 *
 * Each refusal before a write left is `refused` in the audit line; a failure that may have applied
 * says so once.
 */

import {
  getProcessInstance,
  getProcessInstanceVariable,
  setProcessInstanceVariable,
} from "@miragon/pulse-c7-client/sdk"
import type { VariableValueDto } from "@miragon/pulse-c7-client/types"
import { variableChangeBody } from "@miragon/pulse-c7-core"
import { InstanceId, RuntimeError } from "@miragon/pulse-engine-core"
import { currentOperationReference } from "@miragon/pulse-widget-shell/server"
import { refuseForeignId } from "../engine/dialect-arguments.js"
import type {
  ResolvedContractEngine,
  ResolvedEngine,
  RuntimeEngine,
} from "../engine/resolve-engine.js"
import { clusterWriteError, contractToolError } from "../engine/runtime-errors.js"
import { noneIfMissing } from "./engine-port.js"

/** What `engine_change_variable` takes besides its engine. */
export interface VariableChangeArgs {
  readonly processInstanceId: string
  readonly variableName: string
  readonly valueJson: string
}

/** A change Pulse refused before any write left, as the model and the audit line read it. */
function refused(message: string): unknown {
  return contractToolError(new RuntimeError("rejected", message), true)
}

/**
 * The type a change keeps: the variable's own, a String or Long that holds null among them, as the
 * editors keep it; only the type Null, which says nothing of a value, gives way to the new JSON's.
 */
function keptType(current: VariableValueDto | null): { type?: string } {
  const type = current?.type
  return type === undefined || type === null || type === "Null" ? {} : { type }
}

/** The engine variable of the change, its type kept; refused where the value cannot be written. */
function bodyOf(args: VariableChangeArgs, current: VariableValueDto | null) {
  const { variableName: name, valueJson } = args
  try {
    return variableChangeBody({ name, valueJson, ...keptType(current) })
  } catch (error: unknown) {
    if (!RuntimeError.is(error)) throw error
    throw refused(`${error.message} Pulse changed nothing.`)
  }
}

/** Camunda 7: the variable of a running instance written by the C7 adapter's rule. */
async function changeOnCamunda7({ client, engineId }: ResolvedEngine, args: VariableChangeArgs) {
  const { processInstanceId: id, variableName: varName } = args
  if ((await noneIfMissing(getProcessInstance({ client, path: { id } }))) === null) {
    throw refused(`Instance ${id} is not running on engine ${engineId}, so Pulse changed nothing.`)
  }
  const current = await noneIfMissing(
    getProcessInstanceVariable({
      client,
      path: { id, varName },
      query: { deserializeValue: false },
    }),
  )
  const body = bodyOf(args, current)
  await setProcessInstanceVariable({ client, path: { id, varName }, body })
  return { success: true, processInstanceId: id, variableName: varName, type: body.type }
}

/** Camunda 8: c8-core's change over the cluster's writes, with the call's operationReference. */
async function changeOnCluster(engine: ResolvedContractEngine, args: VariableChangeArgs) {
  const { processInstanceId, variableName, valueJson } = args
  refuseForeignId(engine, "instance", processInstanceId)
  const reference = currentOperationReference()
  const commands = reference === undefined ? undefined : engine.backend.commands?.(() => reference)
  if (commands === undefined) {
    throw new Error(`Engine "${engine.engineId}" takes no write on this server: nothing was sent.`)
  }
  try {
    await commands.setVariable(InstanceId(processInstanceId), { name: variableName, valueJson })
  } catch (error: unknown) {
    throw clusterWriteError(error)
  }
  return { success: true, processInstanceId, variableName, operationReference: reference }
}

/** The change `args` on `engine`, the engine a call resolved, by its dialect. */
export function changeVariableOn(engine: RuntimeEngine, args: VariableChangeArgs) {
  return "client" in engine ? changeOnCamunda7(engine, args) : changeOnCluster(engine, args)
}
