/**
 * A Camunda 8 cluster's scanned incidents grouped as `engine_status` groups Camunda 7's (c7-core's
 * `groupIncidents`): by process, a key in its tenant, and by the contract's cause
 * (`IncidentCauses`: the element, the engine's type word and the mask of the message), largest
 * first, then the most recent. A cluster holds no copy of an incident, so every incident is a
 * member. A group's message is its newest incident's, cut as the cockpit cuts an engine's text
 * (`truncateMessage`), since a worker's error on a cluster is often its whole stack trace, with
 * the root cause line beside it where the text has another (`RootCauses`).
 */

import { type Incident, IncidentCauses, RootCauses } from "@miragon/pulse-engine-core"
import { truncateMessage } from "./cluster-scan.js"

/** The scanned incidents of one process (a key in one tenant) and one cause. */
export interface ClusterIncidentGroup {
  readonly processDefinitionKey: string
  readonly tenantId?: string
  readonly activityId: string
  readonly type: string
  readonly message: string
  readonly count: number
  readonly firstAt: string
  readonly lastAt: string
  readonly processInstanceIds: readonly string[]
  readonly rootCause?: string
}

/** Instance ids a group lists at most, as Camunda 7's. */
const LISTED_INSTANCES = 3

export const compareText = (left: string, right: string) =>
  left < right ? -1 : left > right ? 1 : 0

/** A tenant's order: none first, then by id. */
export const compareTenants = (left?: string, right?: string) =>
  compareText(left === undefined ? "" : `~${left}`, right === undefined ? "" : `~${right}`)

/** Newest first, then by id. */
const newestFirst = (left: Incident, right: Incident) =>
  compareText(right.createdAt, left.createdAt) || compareText(left.id, right.id)

/** The incidents of one group, newest first. */
type Members = [Incident, ...Incident[]]

/** A group of `members`: its process, its cause, its count and its newest message. */
function groupOf(members: Members): ClusterIncidentGroup {
  const [newest] = members
  const { bpmnProcessId, tenantId } = newest.definition
  const message = truncateMessage(newest.message) ?? ""
  const rootCause = RootCauses.of(newest.message)
  const instances = [...new Set(members.map(({ instanceId }) => instanceId))]
  return {
    processDefinitionKey: bpmnProcessId,
    ...(tenantId === null ? {} : { tenantId }),
    activityId: newest.elementId,
    type: newest.type,
    message,
    count: members.length,
    firstAt: members.at(-1)?.createdAt ?? newest.createdAt,
    lastAt: newest.createdAt,
    processInstanceIds: instances.slice(0, LISTED_INSTANCES),
    ...(rootCause === undefined || rootCause === message ? {} : { rootCause }),
  }
}

/** The order of groups: the largest first, then the most recent, then where they lie. */
function compareGroups(left: ClusterIncidentGroup, right: ClusterIncidentGroup): number {
  return (
    right.count - left.count ||
    compareText(right.lastAt, left.lastAt) ||
    compareText(left.processDefinitionKey, right.processDefinitionKey) ||
    compareText(left.activityId, right.activityId) ||
    compareText(left.type, right.type) ||
    compareTenants(left.tenantId, right.tenantId)
  )
}

/** The scanned incidents by process (a key in its tenant) and cause, largest first, then newest. */
export function incidentGroups(incidents: readonly Incident[]): ClusterIncidentGroup[] {
  const groups = new Map<string, Members>()
  for (const incident of [...incidents].sort(newestFirst)) {
    const { bpmnProcessId, tenantId } = incident.definition
    const id = [bpmnProcessId, tenantId ?? "", IncidentCauses.of(incident).key].join("\u0000")
    const members = groups.get(id)
    if (members === undefined) groups.set(id, [incident])
    else members.push(incident)
  }
  return [...groups.values()].map(groupOf).sort(compareGroups)
}
