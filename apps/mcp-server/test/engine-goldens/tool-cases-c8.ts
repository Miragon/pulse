import { clusterWorld, INSTANCE_KEY, problemOf } from "./c8-cluster-world.js"
import type { EngineAnswer } from "./fake-c8-cluster.js"

/**
 * The error-path cases of the server's Camunda 8 goldens (error-paths-c8.golden.test.ts) that a
 * tool of the server's own makes, beside the cases every Camunda 8 surface shares
 * (error-cases-c8.ts, a copy of the C8 adapter's): the third table of the goldens' README, which
 * scripts/error-path-goldens.test.mjs leaves to this surface. A ticket draft
 * (`engine_format_incident_issue`, #841 M4) of an incident the cluster answers by its key as
 * resolved, of an open one whose version it answers with its 404 `NOT_FOUND`, of a key it answers
 * with that 404, and of a Camunda 7 incident's id, which is no key. Each answer is the world's
 * (c8-cluster-world.ts) but for the incident it names and that incident's version.
 */

export const TOOL_CASES = [
  "incident-resolved",
  "incident-of-a-version-gone",
  "incident-unknown",
  "incident-id-of-camunda-7",
] as const

export type ToolCase = (typeof TOOL_CASES)[number]

/** The key of the world's order's incident at its charge, resolved since. */
export const RESOLVED_INCIDENT_KEY = "2251799813685382"

/** The key of an open incident of the order's charge whose version the cluster no longer answers. */
export const VERSION_GONE_INCIDENT_KEY = "2251799813685384"

/** A key the cluster knows no incident by. */
export const UNKNOWN_INCIDENT_KEY = "2251799813685399"

const RESOLVED = {
  incidentKey: RESOLVED_INCIDENT_KEY,
  processDefinitionId: "pulse-order",
  processDefinitionKey: "2251799813685326",
  processInstanceKey: INSTANCE_KEY,
  rootProcessInstanceKey: INSTANCE_KEY,
  errorType: "JOB_NO_RETRIES",
  errorMessage: "Card declined: insufficient funds",
  elementId: "Activity_ChargePayment",
  elementInstanceKey: "9007199254741001",
  creationTime: "2026-11-15T08:42:01.002Z",
  state: "RESOLVED",
  tenantId: "<default>",
  jobKey: "9007199254741003",
}

const OPEN_OF_A_VERSION_GONE = {
  ...RESOLVED,
  incidentKey: VERSION_GONE_INCIDENT_KEY,
  state: "ACTIVE",
}

const VERSION_PATH = `/v2/process-definitions/${RESOLVED.processDefinitionKey}`

const INCIDENT_PATH = /^\/v2\/incidents\/(\d+)$/

/** The world, whose order's incident at its charge the cluster answers by its key as resolved. */
export const resolvedIncident: EngineAnswer = (request) =>
  request.target === `/v2/incidents/${RESOLVED_INCIDENT_KEY}`
    ? { body: RESOLVED }
    : clusterWorld(request)

/**
 * The world, whose order's incident at its charge is open, of a version the cluster answers with
 * its 404 `NOT_FOUND`.
 */
export const incidentOfAVersionGone: EngineAnswer = (request) => {
  if (request.target === `/v2/incidents/${VERSION_GONE_INCIDENT_KEY}`) {
    return { body: OPEN_OF_A_VERSION_GONE }
  }
  return request.target === VERSION_PATH
    ? problemOf(
        404,
        "NOT_FOUND",
        `Process definition with key '${RESOLVED.processDefinitionKey}' not found`,
        request.target,
      )
    : clusterWorld(request)
}

/** The world, which answers every incident's key with its 404 `NOT_FOUND`. */
export const missingIncident: EngineAnswer = (request) => {
  const key = INCIDENT_PATH.exec(request.target)?.[1]
  return key === undefined
    ? clusterWorld(request)
    : problemOf(404, "NOT_FOUND", `Incident with key '${key}' not found`, request.target)
}
