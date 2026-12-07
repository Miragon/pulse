/**
 * What `engine_inspect_process_instance` answers of a Camunda 8 cluster's instance (#841 M1): the
 * keys of Camunda 7's answer (c7-core's `InstanceView` as `inspectForModel` hands it on), mapped
 * from the engine contract's `InstanceDetail`, each list cut as Camunda 7's and each cut named in
 * `truncated`, what only Camunda 7 reads null and named in `unread`. Pure.
 *
 * - The head: the version by its numeric key and its BPMN process id (`definition.key`), the
 *   instance's state in the cluster's word (`STATE_WORDS`), its caller (`parentId`). The root of a
 *   called instance's calls, which the contract does not name, is `rootId` null and named in
 *   `unread`; an instance no other called is its own root, which Camunda 7 leaves out too.
 * - `waitingAt`: the waits of the instance and of the instances it called, in the detail's order,
 *   one in a called instance naming it (`processInstanceId`); a job a worker takes is the cluster's
 *   `workerTask`, a job-worker user task's job a `userTask` as c8-core reads it, and the element's
 *   type, a user task's `taskId` and a job's `jobId` are null.
 * - `incidents`: the root incidents of the tree (a cluster copies none), the first 10 by time and
 *   id; its message's first line, one line of at most 300 characters as a row's (a cluster's
 *   message is a worker's whole error text, a stack trace often); the root cause of its whole text
 *   where it says more; with `includeStacktraces` that text condensed and bounded where it holds
 *   more than the message's first line, as a Camunda 7 job's stack trace.
 * - `children`: the running instances it called, by depth, process and id; none for an ended one.
 * - `variables`: its own scope's first 100 by name, each value its JSON (an integer beyond 2^53
 *   its digits) cut at 2,000 characters as every variable read; one the cluster cut off its start,
 *   `truncated`, its length unknown.
 * - `timeline`: the newest 100 steps of its path, oldest first. The instance a call activity's
 *   step called, which Camunda 7 names on that step alone, is named in `unread`: the contract's
 *   path says neither which step is a call activity nor which instance a step called.
 */

import type {
  CalledInstance,
  ElementRun,
  Incident,
  IncidentDetails,
  IncidentId,
  InstanceDetail,
  InstanceSummary,
  Variable,
  WaitState,
} from "@miragon/pulse-engine-core"
import {
  firstRows,
  MAX_INCIDENTS,
  MAX_TIMELINE_ENTRIES,
  MAX_VARIABLES,
  MAX_WAIT_STATES,
} from "../lib/core-adapter/composites.js"
import { parseExactJson } from "../lib/engine/exact-json.js"
import { boundFailureText, condenseStacktrace, truncateMessage } from "../lib/mcp/failure-text.js"
import { MAX_VARIABLE_VALUE_CHARS, truncateVariable } from "../lib/mcp/variable-truncation.js"
import { STATE_WORDS } from "./contract/cluster-history.js"

/** What the call asked for beside the instance. */
interface ClusterInspectOptions {
  readonly variables: boolean
  readonly history: boolean
  readonly stacktrace: boolean
}

/** The details of the incidents shown, by their ids, where the detail's row lacked them whole. */
export type IncidentTexts = ReadonlyMap<IncidentId, IncidentDetails>

/** What only Camunda 7 reads of a wait: null on every wait that has the key. */
const UNREAD_WAITS = ["waitingAt.activityType", "waitingAt.taskId", "waitingAt.jobId"] as const

/**
 * What only Camunda 7 reads of a step: its element's type, null on every step, and the instance a
 * call activity's step called.
 */
const UNREAD_STEPS = ["timeline.activityType", "timeline.calledProcessInstanceId"] as const

type Json = Readonly<Record<string, unknown>>

/** `{ key: value }` where the value is there, else nothing. */
const present = (key: string, value: unknown): Json => (value === undefined ? {} : { [key]: value })

/** The milliseconds from `start` to `end`, where both are there. */
function between(start: string | undefined, end: string | undefined): number | undefined {
  if (start === undefined || end === undefined) return undefined
  return Math.max(0, Date.parse(end) - Date.parse(start))
}

/** The instance's head, Camunda 7's keys in their order. */
function headOf(instance: InstanceSummary): Json {
  const { definition } = instance
  return {
    id: instance.id,
    ...present("businessKey", instance.businessKey),
    definition: {
      key: definition.bpmnProcessId,
      version: definition.version,
      ...present("name", definition.name),
      ...present("tenantId", definition.tenantId ?? undefined),
      id: definition.id,
    },
    state: STATE_WORDS[instance.state],
    ...present("startTime", instance.startedAt),
    ...present("endTime", instance.endedAt),
    ...present("durationMs", between(instance.startedAt, instance.endedAt)),
    ...(instance.parentInstanceId === undefined
      ? {}
      : { parentId: instance.parentInstanceId, rootId: null }),
  }
}

/** What a wait of `kind` names beside its element, in Camunda 7's keys where it has them. */
function kindOf(wait: WaitState): Json {
  switch (wait.kind) {
    case "userTask":
      return {
        kind: wait.kind,
        taskId: null,
        ...present("assignee", wait.assignee),
        ...present("due", wait.dueAt),
      }
    case "workerTask":
      return {
        kind: wait.kind,
        jobId: null,
        taskType: wait.taskType,
        ...present("retries", wait.retriesLeft),
      }
    case "asyncContinuation":
      return { kind: wait.kind, jobId: null, ...present("retries", wait.retriesLeft) }
    case "timer":
      return { kind: wait.kind, jobId: null, ...present("dueDate", wait.dueAt) }
    case "message":
      return {
        kind: wait.kind,
        ...present("eventName", wait.messageName),
        ...present("correlationKey", wait.correlationKey),
      }
    case "signal":
      return { kind: wait.kind, ...present("eventName", wait.signalName) }
    case "other":
      return { kind: wait.kind, description: wait.description }
  }
}

/** A wait as Camunda 7's, its instance named where it is one the instance called. */
function waitOf(wait: WaitState, rootId: string): Json {
  return {
    ...present("processInstanceId", wait.instanceId === rootId ? undefined : wait.instanceId),
    activityId: wait.elementId,
    ...present("activityName", wait.elementName),
    activityType: null,
    ...present("attachedTo", wait.attachedToElementId),
    ...present("since", wait.since),
    ...present("incidentId", wait.incidentId),
    ...kindOf(wait),
  }
}

/** The first line of a text. */
const firstLine = (text: string): string => text.split(/\r?\n/, 1)[0] ?? ""

/**
 * An incident's whole text, its message's first line as a row's and the text's root cause where it
 * says more.
 */
function wordsOf(incident: Incident, texts: IncidentTexts) {
  const details = texts.get(incident.id) ?? incident.details
  const text = details?.text ?? incident.message
  const message = truncateMessage(firstLine(incident.message)) ?? undefined
  const rootCause = details?.rootCause === message ? undefined : details?.rootCause
  return { text, message, rootCause }
}

/** An incident as Camunda 7's: its message's first line, its root cause, its job, its whole text. */
function incidentOf(
  incident: Incident,
  rootId: string,
  texts: IncidentTexts,
  stacktrace: boolean,
): Json {
  const { text, message, rootCause } = wordsOf(incident, texts)
  const more = stacktrace && text.trim() !== firstLine(incident.message).trim()
  return {
    id: incident.id,
    type: incident.type,
    activityId: incident.elementId,
    ...present(
      "processInstanceId",
      incident.instanceId === rootId ? undefined : incident.instanceId,
    ),
    ...present("message", message),
    ...present("rootCause", rootCause),
    ...present("jobId", incident.job?.id),
    since: incident.createdAt,
    ...(more ? { stacktrace: boundFailureText(condenseStacktrace(text)) } : {}),
  }
}

/** The root incidents of the tree, oldest first, then by id, as Camunda 7 orders them. */
export function incidentsByTime(detail: InstanceDetail): Incident[] {
  return [...detail.incidents].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
  )
}

/**
 * How many calls lie between a called instance and the instance inspected; an answer whose callers
 * run in a circle counts each once.
 */
function depthOf(called: CalledInstance, byId: ReadonlyMap<string, CalledInstance>): number {
  const seen = new Set([called.id])
  let parent = byId.get(called.parentInstanceId)
  while (parent !== undefined && !seen.has(parent.id)) {
    seen.add(parent.id)
    parent = byId.get(parent.parentInstanceId)
  }
  return seen.size
}

/** The running instances it called, as Camunda 7's children: by depth, process and id. */
function childrenOf(detail: InstanceDetail) {
  const byId = new Map(detail.calledInstances.map((called) => [called.id, called] as const))
  return detail.calledInstances
    .filter(({ state }) => state === "running" || state === "suspended")
    .map((called) => ({ called, depth: depthOf(called, byId) }))
    .sort(
      (left, right) =>
        left.depth - right.depth ||
        left.called.bpmnProcessId.localeCompare(right.called.bpmnProcessId) ||
        left.called.id.localeCompare(right.called.id),
    )
    .map(({ called }) => ({
      id: called.id,
      parentId: called.parentInstanceId,
      key: called.bpmnProcessId,
      ...present("tenantId", called.tenantId ?? undefined),
      state: called.state === "suspended" ? "SUSPENDED" : "ACTIVE",
    }))
}

/**
 * A variable's value for the model: its JSON, cut as every variable read; one the cluster cut off
 * its start, marked, since its whole length is unknown.
 */
function valueOf({ valueJson, truncated }: Variable): unknown {
  if (truncated) return { value: valueJson.slice(0, MAX_VARIABLE_VALUE_CHARS), truncated: true }
  let value: unknown
  try {
    value = parseExactJson(valueJson)
  } catch {
    value = valueJson
  }
  if (typeof value === "string") {
    const cut = truncateVariable({ value })
    return cut.value === value ? value : cut
  }
  if (valueJson.length <= MAX_VARIABLE_VALUE_CHARS) return value
  return {
    value: valueJson.slice(0, MAX_VARIABLE_VALUE_CHARS),
    truncated: true,
    valueLength: valueJson.length,
  }
}

/** The first `MAX_VARIABLES` variables of its own scope, by name. */
function variablesOf(detail: InstanceDetail, notes: string[]) {
  const own = detail.variables
    .filter(({ scope }) => scope.kind === "instance")
    .sort((left, right) => (left.name < right.name ? -1 : 1))
  const shown = firstRows(own, MAX_VARIABLES, "variables", notes)
  if (detail.truncated.variables) notes.push("variables: the cluster read part of them")
  return Object.fromEntries(shown.map((variable) => [variable.name, valueOf(variable)]))
}

/** A step of its path as Camunda 7's timeline entry. */
function stepOf(run: ElementRun): Json {
  return {
    activityId: run.elementId,
    ...present("activityName", run.elementName),
    activityType: null,
    startTime: run.startedAt,
    ...present("endTime", run.endedAt),
    ...present("durationMs", between(run.startedAt, run.endedAt)),
    ...(run.canceled ? { canceled: true } : {}),
  }
}

/** The newest `MAX_TIMELINE_ENTRIES` steps of its path, oldest first. */
function timelineOf(detail: InstanceDetail, notes: string[]) {
  const { path } = detail
  if (path.length > MAX_TIMELINE_ENTRIES) {
    notes.push(`timeline: the newest ${MAX_TIMELINE_ENTRIES} of ${path.length} entries shown`)
  }
  if (detail.truncated.path) notes.push("timeline: the cluster read the newest steps of the path")
  return path.slice(-MAX_TIMELINE_ENTRIES).map(stepOf)
}

/** The cuts of the cluster's own reads of waits and incidents. */
function clusterCuts({ truncated }: InstanceDetail, notes: string[]): void {
  if (truncated.waitStates) {
    notes.push(
      "waitingAt, children: the cluster read part of the tree's waits and called instances",
    )
  }
  if (truncated.incidents) notes.push("incidents: the cluster holds more than it handed over")
}

/**
 * The answer of `engine_inspect_process_instance` for the cluster's instance `detail`, the details
 * of the incidents shown that the detail's rows lacked in `texts`.
 */
export function clusterInspectView(
  detail: InstanceDetail,
  options: ClusterInspectOptions,
  texts: IncidentTexts = new Map(),
) {
  const rootId = detail.instance.id
  const notes: string[] = []
  const waits = firstRows(detail.waitStates, MAX_WAIT_STATES, "waitingAt", notes)
  const incidents = firstRows(incidentsByTime(detail), MAX_INCIDENTS, "incidents", notes)
  const running = detail.instance.state === "running" || detail.instance.state === "suspended"
  clusterCuts(detail, notes)
  const view = {
    ...headOf(detail.instance),
    waitingAt: waits.map((wait) => waitOf(wait, rootId)),
    incidents: incidents.map((incident) => incidentOf(incident, rootId, texts, options.stacktrace)),
    ...(running ? { children: childrenOf(detail) } : {}),
    ...(options.variables ? { variables: variablesOf(detail, notes) } : {}),
    ...(options.history ? { timeline: timelineOf(detail, notes) } : {}),
  }
  const unread = [
    ...(detail.instance.parentInstanceId === undefined ? [] : ["rootId"]),
    ...UNREAD_WAITS,
    ...(options.history ? UNREAD_STEPS : []),
  ]
  return { ...view, unread, ...(notes.length > 0 ? { truncated: notes } : {}) }
}
