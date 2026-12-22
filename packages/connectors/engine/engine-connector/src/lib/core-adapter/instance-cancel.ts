/**
 * The cancel of one instance on either dialect (S8 of #842, owner decisions W4, W9, W10 (a) and
 * W11 (a)), which `engine_cancel_process_instance` runs, with engine-core's
 * `InstanceCancellations` meaning: a running root instance ends with the instances it called, and
 * a called instance is refused, naming its root, the one to cancel instead. The reason is required
 * on both and reaches the write's audit line alone (`audit.reason`), keyed by its reference: a
 * cluster's cancel takes none, and neither does Camunda 7's cancel of one instance.
 *
 * - Camunda 7: c7-core's `callingRoot` reads the instance's call chain in the runtime, then the
 *   instance is deleted as `engine_delete_process_instance` deletes it without its flags, so the
 *   instances it called end too; an instance the runtime does not hold (unknown or ended) is
 *   rejected by c7-core's `isMissing`.
 * - Camunda 8: c8-core's `C8Commands` over the server's cluster wire (the backend's `commands`),
 *   sending the `operationReference` the registrar minted for the call: the cluster's version
 *   checked against the floor (the writes of each call are built anew, so each call reads it), the
 *   instance read (a 503 cannot tell an unknown key from a busy cluster), then its cancellation.
 *
 * Each refusal before a write left is `refused` in the audit line; a failure that may have applied
 * (a cluster's 504, a proxy's) says so once. The plan of the call names the requests of the cancel
 * it shows.
 */

import { deleteProcessInstance } from "@miragon/pulse-c7-client/sdk"
import { callingRoot } from "@miragon/pulse-c7-core"
import { InstanceId, RuntimeError } from "@miragon/pulse-engine-core"
import type { PlannedRequest } from "@miragon/pulse-widget-shell/server"
import { currentOperationReference } from "@miragon/pulse-widget-shell/server"
import { refuseForeignId } from "../engine/dialect-arguments.js"
import {
  backendFor,
  type EngineRegistry,
  type ResolvedContractEngine,
  type ResolvedEngine,
  type RuntimeEngine,
} from "../engine/resolve-engine.js"
import { clusterWriteError, contractToolError } from "../engine/runtime-errors.js"
import { enginePortFor, isMissingResource } from "./engine-port.js"

/** What `engine_cancel_process_instance` takes besides its engine. */
export interface InstanceCancelArgs {
  readonly processInstanceId: string
  readonly reason: string
}

/** A cancel Pulse refused before any write left, as the model and the audit line read it. */
function refused(message: string): unknown {
  return contractToolError(new RuntimeError("rejected", message), true)
}

/** Camunda 7: a running root instance deleted with what it called, else refused. */
async function cancelOnCamunda7(
  { client, engineId }: ResolvedEngine,
  { processInstanceId: id, reason }: InstanceCancelArgs,
) {
  if (reason.trim() === "") {
    throw refused(`A cancel of instance ${id} needs a reason, so Pulse cancelled nothing.`)
  }
  const root = await callingRoot(enginePortFor(client), id)
  if (root !== undefined) {
    throw refused(
      `Instance ${id} was called by root instance ${root}, and this tool cancels a root instance alone, so Pulse cancelled nothing. Cancel root instance ${root}: the instances it called end with it.`,
    )
  }
  try {
    await deleteProcessInstance({ client, path: { id } })
  } catch (error: unknown) {
    if (!isMissingResource(error)) throw error
    const gone = `Instance ${id} is not running on engine ${engineId}, so Pulse cancelled nothing.`
    throw contractToolError(new RuntimeError("rejected", gone, { cause: error }))
  }
  return { success: true, processInstanceId: id }
}

/** Camunda 8: c8-core's cancel over the cluster's writes, with the call's operationReference. */
async function cancelOnCluster(engine: ResolvedContractEngine, args: InstanceCancelArgs) {
  const { processInstanceId, reason } = args
  refuseForeignId(engine, "instance", processInstanceId)
  const reference = currentOperationReference()
  const commands = reference === undefined ? undefined : engine.backend.commands?.(() => reference)
  if (commands === undefined) {
    throw new Error(`Engine "${engine.engineId}" takes no write on this server: nothing was sent.`)
  }
  try {
    await commands.cancelInstance(InstanceId(processInstanceId), reason)
  } catch (error: unknown) {
    throw clusterWriteError(error)
  }
  return { success: true, processInstanceId, operationReference: reference }
}

/** The cancel `args` on `engine`, the engine a call resolved, by its dialect. */
export function cancelInstanceOn(engine: RuntimeEngine, args: InstanceCancelArgs) {
  return "client" in engine ? cancelOnCamunda7(engine, args) : cancelOnCluster(engine, args)
}

/**
 * The requests the cancel of a running root instance sends on the engine `engine` names, relative
 * to its REST root: Camunda 7 reads the instance's caller, then deletes it; a cluster reads its
 * version for the floor, then the instance, then cancels it. Its plan shows them (S7 of #842); the
 * engine resolved before it.
 */
export function cancelPlanOf(
  { processInstanceId: id, engine }: InstanceCancelArgs & { readonly engine?: string },
  registry: EngineRegistry,
): readonly PlannedRequest[] {
  if (backendFor(engine, registry).backend.dialect === "c7") {
    const callers = { subProcessInstance: id, firstResult: "0", maxResults: "2" }
    return [
      { method: "GET", path: "/process-instance", query: callers },
      { method: "DELETE", path: `/process-instance/${id}` },
    ]
  }
  return [
    { method: "GET", path: "/topology" },
    { method: "GET", path: `/process-instances/${id}` },
    { method: "POST", path: `/process-instances/${id}/cancellation` },
  ]
}
