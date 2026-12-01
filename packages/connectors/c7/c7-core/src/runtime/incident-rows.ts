/**
 * The runtime's incidents as the engine answers them (`/incident`), read through `JsonView`, so an
 * unusable one fails as `RuntimeError("unexpectedResponse")`, and which job or external task one
 * names (which of them is a root incident is `isRootIncident`'s, the family's one rule). An
 * incident outside any process (a failed job of a batch or of the history cleanup) names no
 * element and no instance: a row like any other, which a reader that places incidents on a
 * diagram or an instance leaves out.
 */

import { incidentRecovery } from "../incident-recovery.js"
import type { EnginePort } from "../port.js"
import { compact } from "../util.js"
import { JsonView } from "../json-view.js"
import { isEngineId } from "./engine-ids.js"
import { findUnlessGone } from "./find-unless-gone.js"

/** An open incident of the runtime. */
export interface IncidentRow {
  readonly id: string
  readonly incidentType: string
  /** The element it was raised at; none outside any process. */
  readonly activityId?: string
  readonly processInstanceId?: string
  readonly processDefinitionId?: string
  readonly incidentMessage?: string
  readonly incidentTimestamp: string
  readonly rootCauseIncidentId?: string
  readonly configuration?: string
}

function incidentOf(record: JsonView): IncidentRow {
  return {
    id: record.requiredString("id"),
    incidentType: record.requiredString("incidentType"),
    incidentTimestamp: record.requiredString("incidentTimestamp"),
    ...compact({
      activityId: record.optionalString("activityId"),
      processInstanceId: record.optionalString("processInstanceId"),
      processDefinitionId: record.optionalString("processDefinitionId"),
      incidentMessage: record.optionalString("incidentMessage"),
      rootCauseIncidentId: record.optionalString("rootCauseIncidentId"),
      configuration: record.optionalString("configuration"),
    }),
  }
}

/** The incident the engine answered for one id. */
export function incidentRowOf(answer: unknown): IncidentRow {
  return incidentOf(JsonView.of(answer, "incident"))
}

/**
 * The open incident `incidentId` as the engine answers it: none for one that is gone, and none
 * without a request for an id no engine assigns.
 */
export function findIncidentRow(
  port: EnginePort,
  incidentId: string,
): Promise<IncidentRow | undefined> {
  if (!isEngineId(incidentId)) return Promise.resolve(undefined)
  const input = { pathArgs: [incidentId], query: {} }
  return findUnlessGone(port, "getIncident", input, (answer) => incidentRowOf(answer))
}

/** The incidents of a list answer. */
export function incidentRowsOf(answer: unknown): IncidentRow[] {
  return JsonView.listOf(answer, "incidents").map((record) => incidentOf(record))
}

/**
 * The job or external task whose retry clears `incident`, as `incidentRecovery` names it: none for a
 * custom type and none without a `configuration`.
 */
export function recoveryIdOf(
  incident: Pick<IncidentRow, "incidentType" | "configuration">,
): string | undefined {
  const recovery = incidentRecovery(incident)
  switch (recovery.action) {
    case "retry-job":
      return recovery.jobId
    case "retry-external-task":
      return recovery.externalTaskId
  }
  return undefined
}
