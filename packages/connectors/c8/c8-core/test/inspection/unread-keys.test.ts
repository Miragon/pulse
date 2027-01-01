import { describe, expect, it } from "vitest"
import type { InspectedWait } from "../../src/inspection/inspection-view.js"
import { type ShownParts, UnreadKeys } from "../../src/inspection/unread-keys.js"
import { at, LABEL, ORDER } from "../support/inspected-detail.js"

const unreadOf = (parts: Partial<ShownParts>) =>
  UnreadKeys.of({ state: "ACTIVE", waitingAt: [], ...parts })

const waitOf = (own: Pick<InspectedWait, "kind"> & Partial<InspectedWait>): InspectedWait => ({
  activityId: "wait",
  activityType: null,
  since: at(0),
  ...own,
})

const TYPE = "waitingAt.activityType"
const SUBSCRIPTION = "waitingAt.eventSubscriptionId"
const WORKER = ["waitingAt.workerId", "waitingAt.lockExpirationTime", "waitingAt.errorMessage"]
const STEP = { activityId: "start", activityType: null, startTime: at(0) } as const

describe("UnreadKeys", () => {
  it("names nothing where nothing is shown that Camunda 7 says more of", () => {
    expect(unreadOf({})).toStrictEqual([])
    expect(unreadOf({ children: [], timeline: [] })).toStrictEqual([])
    expect(unreadOf({ state: "COMPLETED" })).toStrictEqual([])
    expect(unreadOf({ state: "SUSPENDED" })).toStrictEqual([])
  })

  it("names the root of a called instance and why an instance was canceled", () => {
    expect(unreadOf({ parentId: ORDER })).toStrictEqual(["rootId"])
    expect(unreadOf({ state: "TERMINATED" })).toStrictEqual(["deleteReason"])
  })

  it.each([
    [waitOf({ kind: "userTask", taskId: "7" }), [TYPE]],
    [waitOf({ kind: "userTask", taskId: null }), [TYPE, "waitingAt.taskId"]],
    [waitOf({ kind: "workerTask", jobId: "50" }), [TYPE, ...WORKER]],
    [waitOf({ kind: "workerTask", jobId: null }), [TYPE, "waitingAt.jobId", ...WORKER]],
    [waitOf({ kind: "timer" }), [TYPE, "waitingAt.dueDate"]],
    [waitOf({ kind: "timer", dueDate: at(5) }), [TYPE]],
    [waitOf({ kind: "signal" }), [TYPE, "waitingAt.eventName", SUBSCRIPTION]],
    [waitOf({ kind: "signal", eventName: "stop" }), [TYPE, SUBSCRIPTION]],
    [waitOf({ kind: "message" }), [TYPE, "waitingAt.eventName", SUBSCRIPTION]],
    [waitOf({ kind: "message", eventName: "paid" }), [TYPE, SUBSCRIPTION]],
    [waitOf({ kind: "other", description: "CALL_ACTIVITY" }), [TYPE]],
    [
      waitOf({ kind: "other", description: "EVENT_BASED_GATEWAY" }),
      [TYPE, "waitingAt.dueDate", "waitingAt.eventName", SUBSCRIPTION],
    ],
    [
      waitOf({ kind: "other", description: "INTERMEDIATE_CATCH_EVENT" }),
      [TYPE, "waitingAt.dueDate", "waitingAt.eventName", SUBSCRIPTION],
    ],
    [
      waitOf({ kind: "other", description: "RECEIVE_TASK" }),
      [TYPE, "waitingAt.eventName", SUBSCRIPTION],
    ],
    [
      { activityId: "order", activityType: null, kind: "asyncContinuation", jobId: "50" } as const,
      [TYPE, "waitingAt.since"],
    ],
  ])("of the wait %j names %j", (wait, keys) => {
    expect(unreadOf({ waitingAt: [wait] })).toStrictEqual(keys)
  })

  it("names a key once, whichever of the waits lacks it", () => {
    const waitingAt = [waitOf({ kind: "message", eventName: "paid" }), waitOf({ kind: "timer" })]
    expect(unreadOf({ waitingAt: [...waitingAt, ...waitingAt] })).toStrictEqual([
      TYPE,
      "waitingAt.dueDate",
      SUBSCRIPTION,
    ])
  })

  it("names what the called instances and the steps of the path leave out", () => {
    const child = { id: LABEL, parentId: ORDER, key: "print", state: "ACTIVE" } as const
    expect(unreadOf({ children: [child], timeline: [STEP] })).toStrictEqual([
      "children.version",
      "children.businessKey",
      "timeline.activityType",
      "timeline.assignee",
      "timeline.calledProcessInstanceId",
      "timeline.incidents",
    ])
  })
})
