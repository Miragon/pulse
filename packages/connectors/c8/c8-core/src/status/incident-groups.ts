import { IncidentCauses, RootCauses } from "@miragon/pulse-engine-core"
import type { ScannedIncident } from "../model/scanned-incidents.js"
import { TextOrder } from "./text-order.js"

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

type Members = [ScannedIncident, ...ScannedIncident[]]

export class IncidentGroups {
  static readonly LISTED_INSTANCES = 3

  static flat(message: string): string {
    return message.replace(/\s+/g, " ").trim()
  }

  static causeOf(group: ClusterIncidentGroup): string {
    return group.rootCause ?? IncidentGroups.flat(group.message)
  }

  static of(
    incidents: readonly ScannedIncident[],
    cutMessage: (message: string) => string,
  ): ClusterIncidentGroup[] {
    const groups = new Map<string, Members>()
    const newestFirst = [...incidents].sort((left, right) => IncidentGroups.newer(left, right))
    for (const incident of newestFirst) {
      const id = IncidentGroups.idOf(incident)
      const members = groups.get(id)
      if (members === undefined) {
        groups.set(id, [incident])
      } else {
        members.push(incident)
      }
    }
    return [...groups.values()]
      .map((members) => IncidentGroups.groupOf(members, cutMessage))
      .sort((left, right) => IncidentGroups.compare(left, right))
  }

  private static idOf(incident: ScannedIncident): string {
    const { bpmnProcessId, tenantId } = incident.definition
    return JSON.stringify([bpmnProcessId, tenantId, IncidentCauses.of(incident).key])
  }

  private static newer(left: ScannedIncident, right: ScannedIncident): number {
    return (
      TextOrder.compare(right.createdAt, left.createdAt) || TextOrder.compare(left.id, right.id)
    )
  }

  private static groupOf(
    members: Members,
    cutMessage: (message: string) => string,
  ): ClusterIncidentGroup {
    const [newest] = members
    const { bpmnProcessId, tenantId } = newest.definition
    const message = cutMessage(newest.message)
    const rootCause = RootCauses.of(newest.message)
    const instances = [...new Set(members.map(({ instanceId }) => instanceId))]
    return {
      processDefinitionKey: bpmnProcessId,
      ...(tenantId === null ? {} : { tenantId }),
      activityId: newest.elementId,
      type: newest.type,
      message,
      count: members.length,
      firstAt: members.reduce((_, member) => member).createdAt,
      lastAt: newest.createdAt,
      processInstanceIds: instances.slice(0, IncidentGroups.LISTED_INSTANCES),
      ...(rootCause === undefined || rootCause === IncidentGroups.flat(message)
        ? {}
        : { rootCause }),
    }
  }

  private static compare(left: ClusterIncidentGroup, right: ClusterIncidentGroup): number {
    return (
      right.count - left.count ||
      TextOrder.compare(right.lastAt, left.lastAt) ||
      TextOrder.compare(left.processDefinitionKey, right.processDefinitionKey) ||
      TextOrder.compare(left.activityId, right.activityId) ||
      TextOrder.compare(left.type, right.type) ||
      TextOrder.tenants(left.tenantId, right.tenantId)
    )
  }
}
