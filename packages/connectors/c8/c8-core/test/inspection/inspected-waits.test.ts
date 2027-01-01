import { ElementId, IncidentId, JobId, TaskId, type WaitState } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { InspectedWaits } from "../../src/inspection/inspected-waits.js"
import { at, LABEL, ORDER } from "../support/inspected-detail.js"

const BASE = { instanceId: ORDER, elementId: ElementId("wait") }
const OWN = { activityId: "wait", activityType: null }

const KINDS: readonly (readonly [WaitState, object])[] = [
  [
    { ...BASE, kind: "userTask", assignee: "demo", dueAt: at(9), taskId: TaskId("77") },
    { ...OWN, kind: "userTask", taskId: "77", assignee: "demo", due: at(9) },
  ],
  [
    { ...BASE, kind: "userTask" },
    { ...OWN, kind: "userTask", taskId: null },
  ],
  [
    { ...BASE, kind: "workerTask", taskType: "charge", retriesLeft: 2, jobId: JobId("50") },
    { ...OWN, kind: "workerTask", jobId: "50", taskType: "charge", retries: 2 },
  ],
  [
    { ...BASE, kind: "workerTask", taskType: "charge", retriesLeft: 2 },
    { ...OWN, kind: "workerTask", jobId: null, taskType: "charge", retries: 2 },
  ],
  [
    { ...BASE, kind: "asyncContinuation", retriesLeft: 0 },
    { ...OWN, kind: "asyncContinuation", jobId: null, retries: 0 },
  ],
  [
    { ...BASE, kind: "asyncContinuation", jobId: JobId("51") },
    { ...OWN, kind: "asyncContinuation", jobId: "51" },
  ],
  [
    { ...BASE, kind: "timer", dueAt: at(5), jobId: JobId("52") },
    { ...OWN, kind: "timer", jobId: "52", dueDate: at(5) },
  ],
  [
    { ...BASE, kind: "timer" },
    { ...OWN, kind: "timer" },
  ],
  [
    { ...BASE, kind: "message", messageName: "paid", correlationKey: "ORD-1" },
    { ...OWN, kind: "message", eventName: "paid", correlationKey: "ORD-1" },
  ],
  [
    { ...BASE, kind: "signal", signalName: "stop" },
    { ...OWN, kind: "signal", eventName: "stop" },
  ],
  [
    { ...BASE, kind: "other", description: "SUB_PROCESS" },
    { ...OWN, kind: "other", description: "SUB_PROCESS" },
  ],
]

describe("InspectedWaits", () => {
  it.each(KINDS)("maps %j to Camunda 7's keys", (wait, shown) => {
    expect(InspectedWaits.of(wait, ORDER)).toStrictEqual(shown)
  })

  it("names what the wait stands at, since when, its incident and the called instance it lies in", () => {
    const wait: WaitState = {
      ...BASE,
      kind: "timer",
      instanceId: LABEL,
      elementName: "Wait",
      attachedToElementId: ElementId("task"),
      since: at(1),
      incidentId: IncidentId("7"),
    }
    expect(InspectedWaits.of(wait, ORDER)).toStrictEqual({
      processInstanceId: LABEL,
      activityId: "wait",
      activityName: "Wait",
      activityType: null,
      attachedTo: "task",
      since: at(1),
      incidentId: "7",
      kind: "timer",
    })
  })
})
