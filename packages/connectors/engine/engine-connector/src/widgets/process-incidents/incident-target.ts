import type { IncidentInstance } from "../../view-models.js"

/**
 * What a row opens: its incident (a copy's root, `targetOf`), the element the crumb names, and the
 * instance that holds it, where a Camunda 8 cluster's incident opens (`incidentPlaceOf`).
 */
export interface IncidentTarget {
  incidentId: string
  /** The element of the incident the row opens, by its name (else its id); null where unknown. */
  label: string | null
  /** The instance that holds the incident the row opens: a copy's root's called instance. */
  processInstanceId: string
  /** That instance's business key; null without one or unread (a copy's called instance). */
  businessKey: string | null
}

/**
 * The incident a row leads to: a copy of a called instance's incident (a call activity's) leads on
 * to the root incident it stands for (`rootIncidentId`, c7-core's `rootIdOfCopy` on the server,
 * whether or not its root was read), never to itself, so the copy is no incident of its own on
 * screen; any other incident is its own. Its label is that incident's element, its instance the
 * one that holds it.
 */
export function targetOf(incident: IncidentInstance): IncidentTarget {
  const rootId = incident.rootIncidentId ?? null
  const { processInstanceId, businessKey } = incident
  if (rootId === null) {
    return { incidentId: incident.id, label: incident.activityName, processInstanceId, businessKey }
  }
  const cause = incident.rootCause ?? null
  return {
    incidentId: rootId,
    label: cause ? (cause.activityName ?? cause.activityId) : null,
    processInstanceId: cause?.processInstanceId ?? processInstanceId,
    businessKey: null,
  }
}
