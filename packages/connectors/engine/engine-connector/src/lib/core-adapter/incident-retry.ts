/**
 * The retry of an incident on either dialect (S5 of #842, owner decisions W2 and W9), which
 * `engine_retry_incident` runs, with engine-core's `IncidentRetries` meaning: the failed job runs
 * again and exactly that incident closes.
 *
 * - Camunda 7: c7-core's `incidentRecovery` over the SDK, as the C7 adapter's port runs it
 *   (`rest-engine-writer.ts`): the retries of the incident's job or external task set to 1; a copy
 *   in a calling instance (`rootIdOfCopy`) retries its root cause; a custom incident is refused,
 *   pointing to `engine_resolve_incident`, and so is one that names no job or task; a job or task
 *   gone before the write is rejected, as the port's `gone` is.
 * - Camunda 8: c8-core's `C8Commands` over the server's cluster wire (the backend's `commands`),
 *   sending the `operationReference` the registrar minted for the call, so the audit line and the
 *   cluster's records name the same number: the job's retries set to 1, then the incident
 *   resolved; only an incident of a job without retries.
 *
 * An incident the engine no longer holds open is refused alike on both. Each refusal before a
 * write left is `refused` in the audit line; a failure that may have applied says so once.
 */

import {
  getIncident,
  setExternalTaskResourceRetries,
  setJobRetries,
} from "@miragon/pulse-c7-client/sdk"
import type { Client } from "@miragon/pulse-c7-client"
import type { IncidentDto } from "@miragon/pulse-c7-client/types"
import { incidentRecovery, rootIdOfCopy } from "@miragon/pulse-c7-core"
import { IncidentId, RuntimeError } from "@miragon/pulse-engine-core"
import { currentOperationReference } from "@miragon/pulse-widget-shell/server"
import { refuseForeignId } from "../engine/dialect-arguments.js"
import type {
  ResolvedContractEngine,
  ResolvedEngine,
  RuntimeEngine,
} from "../engine/resolve-engine.js"
import { clusterWriteError, contractToolError } from "../engine/runtime-errors.js"
import { isMissingResource, noneIfMissing } from "./engine-port.js"

const ONE_RETRY = { retries: 1 }

/** A retry Pulse refused before any write left, as the model and the audit line read it. */
function refused(message: string): unknown {
  return contractToolError(new RuntimeError("rejected", message), true)
}

/** The incident `id` of a Camunda 7 engine while it is open, else none. */
const openIncident = (client: Client, id: string): Promise<IncidentDto | null> =>
  noneIfMissing(getIncident({ client, path: { id } }))

/**
 * The write `put` of the retries of `what` (`job job-1`) the incident `rootId` names, on engine
 * `engineId`: a target the engine no longer holds (`isMissingResource`, completed or deleted since
 * the incident's read) is gone, a `rejected` failure as the C7 adapter's port says it
 * (`rest-engine-writer.ts`), and its audit line `failed`, since the write left.
 */
async function retryTarget(put: Promise<unknown>, what: string, rootId: string, engineId: string) {
  try {
    await put
  } catch (error: unknown) {
    if (!isMissingResource(error)) throw error
    const gone = `The ${what} of incident ${rootId} is no longer on engine ${engineId}, so Pulse retried nothing.`
    throw contractToolError(new RuntimeError("rejected", gone, { cause: error }))
  }
}

/** The root cause `rootId` the copy `incidentId` stands for, refused where it is no longer open. */
async function rootOfCopy(client: Client, incidentId: string, rootId: string) {
  const root = await openIncident(client, rootId)
  if (root !== null) return root
  throw refused(
    `Incident ${incidentId} stands for incident ${rootId} of a called instance, which is no longer open, so Pulse retried nothing.`,
  )
}

/** What a retry of the root cause `root` (`rootId`) set: its job's or external task's retries. */
async function retryRootCause(
  { client, engineId }: ResolvedEngine,
  root: IncidentDto,
  rootId: string,
) {
  const recovery = incidentRecovery(root)
  const type = String(root.incidentType)
  switch (recovery.action) {
    case "retry-job": {
      const { jobId } = recovery
      const put = setJobRetries({ client, path: { id: jobId }, body: ONE_RETRY })
      await retryTarget(put, `job ${jobId}`, rootId, engineId)
      return { jobId }
    }
    case "retry-external-task": {
      const { externalTaskId } = recovery
      const put = setExternalTaskResourceRetries({
        client,
        path: { id: externalTaskId },
        body: ONE_RETRY,
      })
      await retryTarget(put, `external task ${externalTaskId}`, rootId, engineId)
      return { externalTaskId }
    }
    case "resolve":
      throw refused(
        `Incident ${rootId} is a custom incident (${type}), which no retry clears, so Pulse retried nothing. Fix its cause, then resolve it with engine_resolve_incident.`,
      )
    case "none":
      throw refused(
        `Incident ${rootId} (${type}) names no job or external task, so Pulse retried nothing.`,
      )
  }
}

/** Camunda 7: the retries of the root cause's job or external task set to 1, else refused. */
async function retryOnCamunda7(engine: ResolvedEngine, incidentId: string) {
  const { client, engineId } = engine
  const incident = await openIncident(client, incidentId)
  if (incident === null) {
    throw refused(
      `Incident ${incidentId} is not open on engine ${engineId}, so Pulse retried nothing.`,
    )
  }
  const rootId = rootIdOfCopy(incident)
  const root = rootId === undefined ? incident : await rootOfCopy(client, incidentId, rootId)
  const retried = await retryRootCause(engine, root, rootId ?? incidentId)
  const copied = rootId === undefined ? {} : { rootCauseIncidentId: rootId }
  return { success: true, incidentId, ...copied, ...retried, retries: 1 }
}

/** Camunda 8: c8-core's retry over the cluster's writes, with the call's operationReference. */
async function retryOnCluster(engine: ResolvedContractEngine, incidentId: string) {
  refuseForeignId(engine, "incident", incidentId)
  const reference = currentOperationReference()
  const commands = reference === undefined ? undefined : engine.backend.commands?.(() => reference)
  if (commands === undefined) {
    throw new Error(`Engine "${engine.engineId}" takes no write on this server: nothing was sent.`)
  }
  try {
    await commands.retryIncident(IncidentId(incidentId))
  } catch (error: unknown) {
    throw clusterWriteError(error)
  }
  return { success: true, incidentId, retries: 1, operationReference: reference }
}

/** The retry of `incidentId` on `engine`, the engine a call resolved, by its dialect. */
export function retryIncidentOn(engine: RuntimeEngine, incidentId: string) {
  return "client" in engine
    ? retryOnCamunda7(engine, incidentId)
    : retryOnCluster(engine, incidentId)
}
