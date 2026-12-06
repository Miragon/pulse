/**
 * The instance view of inspect, wait, advance, retry and deploy, assembled from
 * what `inspect` loaded. Pure and deterministic: the view does not depend on the order of the
 * engine's lists (except the timeline, which keeps the history order).
 */

import { incidentRecovery } from "./incident-recovery.js"
import { nextSteps } from "./next.js"
import { isRootIncident } from "./root-incident.js"
import {
  compareText,
  compareTime,
  definitionKeyOf,
  field,
  num,
  type Rec,
  str,
  yes,
} from "./records.js"
import { timelineOf } from "./timeline.js"
import type {
  ChildView,
  DefinitionView,
  IncidentView,
  InstanceData,
  InstanceState,
  InstanceView,
} from "./types.js"
import { compact, isRecord, nonEmpty } from "./util.js"
import { plainVariables } from "./variables.js"
import { waitStates } from "./waits.js"

function definitionView(dto: Rec | undefined, id: string): DefinitionView {
  return {
    key: str(dto, "key") ?? definitionKeyOf(id) ?? "",
    ...compact({
      version: num(dto, "version"),
      name: str(dto, "name"),
      tenantId: nonEmpty(str(dto, "tenantId")),
    }),
    id,
  }
}

/**
 * From the history record, else from the definition list, else from the definition id; its tenant
 * always the version's (its definition row's), never the instance's: a shared definition (none)
 * runs instances a tenant id provider gave a tenant.
 */
function definitionOf(data: InstanceData): DefinitionView {
  const { history, runtime } = data
  const historyId = str(history, "processDefinitionId")
  if (historyId !== undefined) {
    const version = data.definitions.find((definition) => str(definition, "id") === historyId)
    return {
      key: str(history, "processDefinitionKey") ?? definitionKeyOf(historyId) ?? "",
      ...compact({
        version: num(history, "processDefinitionVersion"),
        name: str(history, "processDefinitionName"),
        tenantId: nonEmpty(str(version, "tenantId")),
      }),
      id: historyId,
    }
  }
  const id = field(runtime, "definitionId")
  return definitionView(
    data.definitions.find((definition) => str(definition, "id") === id),
    id,
  )
}

/** The states of an instance that runs: its runtime's, and its history record's while it runs. */
const LIVE_STATES: ReadonlySet<string> = new Set(["ACTIVE", "SUSPENDED"])

/** Whether `state` is one of an instance that runs; any other says it ended. */
export function isLiveState(state: string): boolean {
  return LIVE_STATES.has(state)
}

/** The state an instance's history record names; COMPLETED where it names none. */
function historicState(history: Rec | undefined): InstanceState {
  return (str(history, "state") ?? "COMPLETED") as InstanceState
}

/**
 * Whether an instance's history record says it ended: its state is past running (COMPLETED, or
 * terminated externally or internally), the state the view of an instance the runtime no longer
 * holds shows. No record (an id the engine never held, history level none) says nothing of the
 * kind, and a record that still runs neither, whatever the runtime answered.
 */
export function endedInHistory(history: unknown): boolean {
  return isRecord(history) && !isLiveState(historicState(history))
}

function stateOf(data: InstanceData): InstanceState {
  if (data.runtime !== undefined) return yes(data.runtime, "suspended") ? "SUSPENDED" : "ACTIVE"
  return historicState(data.history)
}

function header(data: InstanceData) {
  const { history, runtime } = data
  const root = str(history, "rootProcessInstanceId")
  return {
    id: data.id,
    ...compact({ businessKey: str(history, "businessKey") ?? str(runtime, "businessKey") }),
    definition: definitionOf(data),
    state: stateOf(data),
    ...compact({
      startTime: str(history, "startTime"),
      endTime: str(history, "endTime"),
      durationMs: num(history, "durationInMillis"),
      deleteReason: str(history, "deleteReason"),
      parentId: str(history, "superProcessInstanceId") ?? data.parentId,
      rootId: root === data.id ? undefined : root,
    }),
  }
}

function incidentView(data: InstanceData, incident: Rec): IncidentView {
  const id = field(incident, "id")
  const type = field(incident, "incidentType")
  const pid = str(incident, "processInstanceId")
  const recovery = incidentRecovery({
    incidentType: type,
    configuration: str(incident, "configuration"),
  })
  const cause = data.causes.get(id)
  const message = str(incident, "incidentMessage")
  return {
    id,
    type,
    activityId: field(incident, "activityId"),
    ...compact({
      processInstanceId: pid === data.id ? undefined : pid,
      message,
      // left out when it says the same as the message
      rootCause: cause?.rootCause === message ? undefined : cause?.rootCause,
      jobId: recovery.action === "retry-job" ? recovery.jobId : undefined,
      externalTaskId:
        recovery.action === "retry-external-task" ? recovery.externalTaskId : undefined,
    }),
    since: field(incident, "incidentTimestamp"),
    ...compact({ annotation: str(incident, "annotation"), stacktrace: cause?.stacktrace }),
  }
}

/** The open root cause incidents of the tree, by time and id. */
export function rootIncidents(incidents: readonly Rec[]): Rec[] {
  return incidents
    .filter(isRootIncident)
    .toSorted(
      (left, right) =>
        compareTime(str(left, "incidentTimestamp"), str(right, "incidentTimestamp")) ||
        compareText(field(left, "id"), field(right, "id")),
    )
}

function children(data: InstanceData): ChildView[] {
  const versions = new Map(
    data.definitions.map((definition) => [str(definition, "id"), definition]),
  )
  return data.tree
    .filter((node) => node.depth > 0)
    .toSorted(
      (left, right) =>
        left.depth - right.depth ||
        compareText(left.definitionKey ?? "", right.definitionKey ?? "") ||
        compareText(left.id, right.id),
    )
    .map((node): ChildView => {
      const definition = versions.get(node.definitionId)
      return {
        id: node.id,
        parentId: node.parentId ?? data.id,
        key: node.definitionKey ?? field(definition, "key"),
        ...compact({
          version: num(definition, "version"),
          tenantId: nonEmpty(str(definition, "tenantId")),
          businessKey: node.businessKey,
        }),
        state: node.suspended ? "SUSPENDED" : "ACTIVE",
      }
    })
}

/** The instance view of the loaded data. */
export function instanceView(data: InstanceData): InstanceView {
  const active = data.runtime !== undefined
  const propagated = data.incidents.filter((incident) => !isRootIncident(incident)).length
  const view = {
    ...header(data),
    waitingAt: active ? waitStates(data) : [],
    incidents: rootIncidents(data.incidents).map((incident) => incidentView(data, incident)),
    ...compact({ propagatedIncidents: propagated > 0 ? propagated : undefined }),
    children: children(data),
    ...compact({
      variables: data.variables === undefined ? undefined : plainVariables(data.variables),
      timeline:
        data.timeline === undefined
          ? undefined
          : timelineOf(data.timeline, data.historicIncidents ?? []),
      truncated: data.truncated ? (true as const) : undefined,
    }),
  }
  return { ...view, next: nextSteps(view, data.historyRequested) }
}
