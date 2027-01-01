/**
 * Every key of Camunda 7's instance view has its place in a cluster's: `answered` where the cluster
 * says it wherever it applies, `unread` where a shown row can lack it and `unread` of the answer
 * then names it (for which kind of wait: c8-core's unread-keys.test.ts), `elsewhere` where another key says it, `none` where a cluster has nothing to tell,
 * `added` where a surface adds it. The records are complete by type, so a key new in c7-core's view
 * fails the type check until it is placed here, and the inspection of an instance that lacks all it
 * can names exactly the keys placed as unread. Only an incident of a step (`TimelineIncident`) has
 * no record of its own: `timeline.incidents` is unread as a whole.
 */

import type {
  ChildView,
  DefinitionView,
  IncidentView,
  InstanceView,
  TimelineEntry,
  WaitState,
} from "@miragon/pulse-c7-core"
import { ClusterInspection } from "@miragon/pulse-c8-core"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type InstanceDetail,
  InstanceId,
  IsoTimestamp,
  type WaitState as ContractWait,
} from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"

type KeyOf<T> = T extends unknown ? keyof T : never
type Place = "answered" | "unread" | "elsewhere" | "none" | "added"
type Placed<View> = Readonly<Record<KeyOf<View>, Place>>

const HEAD: Placed<InstanceView> = {
  id: "answered",
  businessKey: "answered",
  definition: "answered",
  state: "answered",
  startTime: "answered",
  endTime: "answered",
  durationMs: "answered",
  deleteReason: "unread",
  parentId: "answered",
  rootId: "unread",
  waitingAt: "answered",
  incidents: "answered",
  propagatedIncidents: "none",
  children: "answered",
  variables: "answered",
  timeline: "answered",
  truncated: "answered",
  next: "added",
  waited: "added",
}

const DEFINITION: Placed<DefinitionView> = {
  key: "answered",
  version: "answered",
  name: "answered",
  tenantId: "answered",
  id: "answered",
}

const WAITS: Placed<WaitState> = {
  processInstanceId: "answered",
  activityId: "answered",
  activityName: "answered",
  activityType: "unread",
  // A cluster's wait is the element its token stands at, never an event attached to it.
  attachedTo: "none",
  since: "unread",
  incidentId: "answered",
  kind: "answered",
  taskId: "unread",
  // A cluster names a user task by its element.
  name: "elsewhere",
  assignee: "answered",
  due: "answered",
  // An external task's id and topic are a job's: `jobId` and `taskType`.
  externalTaskId: "elsewhere",
  topic: "elsewhere",
  workerId: "unread",
  lockExpirationTime: "unread",
  retries: "answered",
  errorMessage: "unread",
  jobId: "unread",
  dueDate: "unread",
  // A cluster suspends an instance, not a job: its `state`.
  suspended: "elsewhere",
  // What a job last failed with is `errorMessage`, the one key for a worker's job.
  exceptionMessage: "elsewhere",
  eventSubscriptionId: "unread",
  eventName: "unread",
  executionId: "none",
}

const INCIDENTS: Placed<IncidentView> = {
  id: "answered",
  type: "answered",
  activityId: "answered",
  processInstanceId: "answered",
  message: "answered",
  rootCause: "answered",
  jobId: "answered",
  externalTaskId: "elsewhere",
  since: "answered",
  annotation: "none",
  // Left out where the message says it all.
  stacktrace: "answered",
}

const CHILDREN: Placed<ChildView> = {
  id: "answered",
  parentId: "answered",
  key: "answered",
  version: "unread",
  tenantId: "answered",
  businessKey: "unread",
  state: "answered",
}

const STEPS: Placed<TimelineEntry> = {
  activityId: "answered",
  activityName: "answered",
  activityType: "unread",
  startTime: "answered",
  endTime: "answered",
  durationMs: "answered",
  canceled: "answered",
  assignee: "unread",
  calledProcessInstanceId: "unread",
  incidents: "unread",
}

const unreadIn = (keys: Readonly<Record<string, Place>>, list = "") =>
  Object.keys(keys)
    .filter((key) => keys[key] === "unread")
    .map((key) => `${list}${key}`)

const ID = InstanceId("10")
const WAIT = { instanceId: ID, elementId: ElementId("wait") }

/** A wait of each kind a cluster has, each with all it can lack left out. */
const EACH_WAIT: readonly ContractWait[] = [
  { ...WAIT, kind: "userTask" },
  { ...WAIT, kind: "workerTask", taskType: "charge" },
  { ...WAIT, kind: "timer" },
  { ...WAIT, kind: "message" },
  { ...WAIT, kind: "signal" },
  { ...WAIT, kind: "other", description: "CALL_ACTIVITY" },
]

function detailOf(state: "running" | "terminated"): InstanceDetail {
  return {
    instance: {
      id: ID,
      definition: {
        id: DefinitionId("1"),
        bpmnProcessId: BpmnProcessId("order"),
        tenantId: null,
        version: 1,
      },
      state,
      hasIncident: false,
      parentInstanceId: InstanceId("9"),
    },
    path: [
      {
        elementId: ElementId("start"),
        startedAt: IsoTimestamp("2026-11-01T08:00:00.000Z"),
        canceled: false,
      },
    ],
    waitStates: EACH_WAIT,
    incidents: [],
    calledInstances: [
      {
        id: InstanceId("11"),
        parentInstanceId: ID,
        bpmnProcessId: BpmnProcessId("label"),
        tenantId: null,
        state: "running",
      },
    ],
    variables: [],
    truncated: { path: false, incidents: false, waitStates: false, variables: false },
  }
}

describe("the keys of Camunda 7's instance view in a cluster's", () => {
  it("are named in unread exactly where a cluster's answer can lack them", () => {
    const named = new Set(
      (["running", "terminated"] as const).flatMap(
        (state) => ClusterInspection.of(detailOf(state), { history: true }).unread,
      ),
    )
    expect([...named].sort()).toEqual(
      [
        ...unreadIn(HEAD),
        ...unreadIn(DEFINITION, "definition."),
        ...unreadIn(WAITS, "waitingAt."),
        ...unreadIn(INCIDENTS, "incidents."),
        ...unreadIn(CHILDREN, "children."),
        ...unreadIn(STEPS, "timeline."),
      ].sort(),
    )
  })
})
