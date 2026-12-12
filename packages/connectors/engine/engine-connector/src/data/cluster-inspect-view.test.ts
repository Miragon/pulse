/**
 * What `engine_inspect_process_instance` answers of a Camunda 8 cluster's instance (#841 M1): the
 * kit world's instances, their details patched per case, mapped into the keys of Camunda 7's answer:
 * the head in the cluster's words, every wait kind, the root incidents oldest first and their texts,
 * the running instances called, the own scope's variables cut as every variable read, the path's
 * newest steps, each list cut as Camunda 7's with the cut named in `truncated`, and what only Camunda
 * 7 reads null and named in `unread`: a called instance's root, a wait's element type and ids, a
 * step's element type and the instance a step called.
 */

import { describe, expect, it } from "vitest"
import {
  ElementId,
  type Incident,
  IncidentId,
  type InstanceDetail,
  InstanceId,
  IsoTimestamp,
  TaskId,
  TenantId,
  type Variable,
  type WaitState,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "./cluster-incidents.test-support.js"
import { clusterInspectView } from "./cluster-inspect-view.js"

const ALL = { variables: true, history: true, stacktrace: true }
const NONE = { variables: false, history: false, stacktrace: false }

/** The kit world's detail of `instance` (`fake-DSP-3001`, say). */
async function detailOf(instance: string): Promise<InstanceDetail> {
  const detail = await worldRuntime().getInstanceDetail(InstanceId(instance))
  if (detail === undefined) throw new Error(`no ${instance} in the kit's world`)
  return detail
}

const CALLER = "fake-DSP-3001"
const CALLED = "fake-label-of-DSP-3001"
const at = (second: number) =>
  IsoTimestamp(new Date(Date.UTC(2026, 10, 1, 8, 0, second)).toISOString())

/** The `n`th incident of the inspected instance, raised `n` seconds in. */
const incidentAt = (detail: InstanceDetail, n: number, message = `failed ${n}`): Incident => ({
  ...detail.incidents[0],
  id: IncidentId(`incident-${String(n).padStart(2, "0")}`),
  instanceId: detail.instance.id,
  message,
  createdAt: at(n),
  details: undefined,
})

const variable = (name: string, valueJson: string, truncated = false): Variable => ({
  name,
  scope: { kind: "instance" },
  valueJson,
  truncated,
})

describe("a cluster's instance in Camunda 7's keys", () => {
  it("names its version by key and process, its state in the cluster's word, its caller and its tenant", async () => {
    const called = await detailOf(CALLED)
    const tenant = { ...called.instance.definition, tenantId: TenantId("eu") }
    const ended = {
      ...called,
      instance: { ...called.instance, definition: tenant, state: "terminated" as const },
    }
    const view = clusterInspectView(
      {
        ...ended,
        instance: { ...ended.instance, startedAt: at(0), endedAt: at(90) },
      },
      NONE,
    )
    expect(view).toMatchObject({
      id: CALLED,
      definition: { key: "pulse-label", version: 1, tenantId: "eu", id: tenant.id },
      state: "TERMINATED",
      startTime: at(0),
      endTime: at(90),
      durationMs: 90_000,
      parentId: CALLER,
      rootId: null,
    })
    // The root of its calls the contract does not name: rootId is unread.
    expect(view.unread).toEqual(["rootId", "waitingAt.activityType", "waitingAt.jobId"])
    // An ended instance names no called instances: none run.
    expect(view).not.toHaveProperty("children")
    expect(view).not.toHaveProperty("truncated")
  })

  it("maps every wait kind to Camunda 7's keys, a task's id its key, the element's type and a job's id null", async () => {
    const detail = await detailOf(CALLER)
    const base = { instanceId: detail.instance.id, elementId: ElementId("wait"), since: at(1) }
    const waits: WaitState[] = [
      { ...base, kind: "userTask", assignee: "demo", dueAt: at(9), taskId: TaskId("77") },
      { ...base, kind: "userTask" },
      { ...base, kind: "workerTask", taskType: "charge", retriesLeft: 2 },
      { ...base, kind: "asyncContinuation", retriesLeft: 0 },
      { ...base, kind: "timer", dueAt: at(5), attachedToElementId: ElementId("task") },
      { ...base, kind: "message", messageName: "paid", correlationKey: "ORD-1" },
      { ...base, kind: "signal", signalName: "stop" },
      { ...base, kind: "other", description: "SUB_PROCESS", elementName: "Sub" },
    ]
    const view = clusterInspectView({ ...detail, waitStates: waits }, NONE)
    const own = { activityId: "wait", activityType: null, since: at(1) }
    expect(view.waitingAt).toEqual([
      { ...own, kind: "userTask", taskId: "77", assignee: "demo", due: at(9) },
      { ...own, kind: "userTask", taskId: null },
      { ...own, kind: "workerTask", jobId: null, taskType: "charge", retries: 2 },
      { ...own, kind: "asyncContinuation", jobId: null, retries: 0 },
      { ...own, attachedTo: "task", kind: "timer", jobId: null, dueDate: at(5) },
      { ...own, kind: "message", eventName: "paid", correlationKey: "ORD-1" },
      { ...own, kind: "signal", eventName: "stop" },
      { ...own, activityName: "Sub", kind: "other", description: "SUB_PROCESS" },
    ])
    // An instance no other called is its own root, which Camunda 7 leaves out too.
    expect(view).not.toHaveProperty("rootId")
    expect(view.unread).toEqual(["waitingAt.activityType", "waitingAt.jobId"])
  })

  it("names the instance a wait or an incident lies in where it is one it called, and its running children", async () => {
    const view = clusterInspectView(await detailOf(CALLER), NONE)
    expect(view.waitingAt).toEqual([expect.objectContaining({ processInstanceId: CALLED })])
    expect(view.incidents).toEqual([expect.objectContaining({ processInstanceId: CALLED })])
    expect(view.children).toEqual([
      { id: CALLED, parentId: CALLER, key: "pulse-label", state: "ACTIVE" },
    ])
  })

  it("orders its children by depth, process and id, the suspended as such, the ended left out", async () => {
    const detail = await detailOf(CALLER)
    const [label] = detail.calledInstances
    const child = (id: string, parent: string, process: string) => ({
      ...label,
      id: InstanceId(id),
      parentInstanceId: InstanceId(parent),
      bpmnProcessId: process as typeof label.bpmnProcessId,
    })
    const view = clusterInspectView(
      {
        ...detail,
        calledInstances: [
          child("9", "2", "pulse-a"),
          { ...child("3", CALLER, "pulse-b"), state: "suspended" },
          child("2", CALLER, "pulse-a"),
          { ...child("4", CALLER, "pulse-a"), state: "completed" },
        ],
      },
      NONE,
    )
    expect(view.children).toEqual([
      expect.objectContaining({ id: "2", parentId: CALLER, state: "ACTIVE" }),
      expect.objectContaining({ id: "3", key: "pulse-b", state: "SUSPENDED" }),
      expect.objectContaining({ id: "9", parentId: "2" }),
    ])
    // An answer whose callers run in a circle is no endless walk: each counts once.
    const circle = clusterInspectView(
      { ...detail, calledInstances: [child("7", "8", "pulse-a"), child("8", "7", "pulse-a")] },
      NONE,
    )
    expect(circle.children?.map(({ id }) => id)).toEqual(["7", "8"])
  })

  it("shows the first 10 root incidents oldest first, each message's first line, its root cause where it says more", async () => {
    const detail = await detailOf(CALLER)
    const trace =
      "java.lang.IllegalStateException: no card\n\tat x.Y(Y.java:1)\nCaused by: x.Gone: card gateway"
    const incidents = [
      ...Array.from({ length: 11 }, (_, n) => incidentAt(detail, 12 - n)),
      incidentAt(detail, 0, trace),
    ]
    const texts = new Map([
      [
        IncidentId("incident-00"),
        {
          kind: "errorMessage" as const,
          text: trace,
          truncated: false,
          rootCause: "Gone: card gateway",
        },
      ],
    ])
    const view = clusterInspectView({ ...detail, incidents }, NONE, texts)
    expect(view.incidents.map(({ id }) => id)).toEqual(
      Array.from(
        { length: 10 },
        (_, n) => `incident-${String(n === 0 ? 0 : n + 1).padStart(2, "0")}`,
      ),
    )
    expect(view.incidents[0]).toEqual({
      id: "incident-00",
      type: detail.incidents[0]?.type,
      activityId: detail.incidents[0]?.elementId,
      message: "java.lang.IllegalStateException: no card",
      rootCause: "Gone: card gateway",
      jobId: detail.incidents[0]?.job?.id,
      since: at(0),
    })
    expect(view.incidents[1]).toMatchObject({ message: "failed 2" })
    expect(view.incidents[1]).not.toHaveProperty("rootCause")
    expect(view.truncated).toEqual(["incidents: 10 of 12 shown"])
  })

  it("hands on the whole text condensed and bounded only where asked and it holds more than its first line", async () => {
    const detail = await detailOf(CALLER)
    const [incident] = detail.incidents
    const long = `boom\n${"z".repeat(8000)}`
    const one = clusterInspectView(
      { ...detail, incidents: [{ ...incident, message: "one line", details: undefined }] },
      ALL,
    )
    expect(one.incidents[0]).not.toHaveProperty("stacktrace")
    const many = clusterInspectView(
      { ...detail, incidents: [{ ...incident, message: long, details: undefined }] },
      ALL,
    )
    expect(many.incidents[0]?.stacktrace).toMatch(/^boom\n/)
    expect(many.incidents[0]?.stacktrace).toContain("characters truncated")
    const unasked = clusterInspectView(
      { ...detail, incidents: [{ ...incident, message: long, details: undefined }] },
      NONE,
    )
    expect(unasked.incidents[0]).not.toHaveProperty("stacktrace")
  })

  it("cuts a message's first line to one row of 300 characters", async () => {
    const detail = await detailOf(CALLER)
    const view = clusterInspectView(
      { ...detail, incidents: [incidentAt(detail, 1, `a  b ${"c".repeat(400)}`)] },
      NONE,
    )
    expect(view.incidents[0]?.message).toBe(`a b ${"c".repeat(296)}…`)
  })

  it("shows its own scope's first 100 variables by name, each value its JSON cut as every variable read", async () => {
    const detail = await detailOf(CALLER)
    const many = Array.from({ length: 101 }, (_, n) =>
      variable(`v${String(n).padStart(3, "0")}`, String(n)),
    )
    const local: Variable = {
      ...variable("aLocal", "1"),
      scope: { kind: "element", elementId: ElementId("task") },
    }
    const view = clusterInspectView(
      {
        ...detail,
        variables: [
          ...many,
          local,
          variable("big", "9223372036854775807"),
          variable("text", JSON.stringify("x".repeat(2500))),
          variable("json", JSON.stringify({ items: "y".repeat(2500) })),
          variable("cut", '{"items": "yyy', true),
          variable("cutText", '"zzz\\nzz\\u00', true),
          variable("small", '{"a":[1,2]}'),
        ],
      },
      { ...NONE, variables: true },
    )
    const variables = view.variables ?? {}
    expect(Object.keys(variables)).toHaveLength(100)
    expect(variables).not.toHaveProperty("aLocal")
    expect(variables).toMatchObject({
      big: { value: "9223372036854775807", valueJson: "9223372036854775807" },
      cut: { value: '{"items": "yyy', truncated: true },
      cutText: { value: "zzz\nzz", truncated: true },
      small: { a: [1, 2] },
      text: { value: "x".repeat(2000), truncated: true, valueLength: 2500 },
    })
    expect(variables.json).toEqual({
      value: JSON.stringify({ items: "y".repeat(2500) }).slice(0, 2000),
      truncated: true,
      valueLength: JSON.stringify({ items: "y".repeat(2500) }).length,
    })
    expect(variables.cut).not.toHaveProperty("valueLength")
    expect(view.truncated).toEqual(["variables: 100 of 107 shown"])
  })

  it("shows the newest 100 steps of its path as its timeline, oldest first, and names the cluster's own cuts", async () => {
    const detail = await detailOf(CALLER)
    const path = Array.from({ length: 105 }, (_, n) => ({
      elementId: ElementId(`step${n}`),
      startedAt: at(n),
      ...(n < 104 ? { endedAt: at(n + 1) } : {}),
      canceled: n === 103,
    }))
    const view = clusterInspectView(
      {
        ...detail,
        path,
        truncated: { path: true, incidents: true, waitStates: true, variables: true },
      },
      ALL,
    )
    expect(view.timeline).toHaveLength(100)
    expect(view.timeline?.[0]).toEqual({
      activityId: "step5",
      activityType: null,
      startTime: at(5),
      endTime: at(6),
      durationMs: 1000,
    })
    expect(view.timeline?.slice(-2)).toEqual([
      expect.objectContaining({ activityId: "step103", canceled: true }),
      { activityId: "step104", activityType: null, startTime: at(104) },
    ])
    // Which step called which instance the contract's path does not say.
    expect(view.timeline?.some((step) => "calledProcessInstanceId" in step)).toBe(false)
    expect(view.unread).toEqual([
      "waitingAt.activityType",
      "waitingAt.jobId",
      "timeline.activityType",
      "timeline.calledProcessInstanceId",
    ])
    expect(view.truncated).toEqual([
      "waitingAt, children: the cluster read part of the tree's waits and called instances",
      "incidents: the cluster holds more than it handed over",
      "variables: the cluster read part of them",
      "timeline: the newest 100 of 105 entries shown",
      "timeline: the cluster read the newest steps of the path",
    ])
  })

  it("shows the first 100 waits, the cut named", async () => {
    const detail = await detailOf(CALLER)
    const [wait] = detail.waitStates
    const waits = Array.from({ length: 102 }, (_, n) => ({
      ...wait,
      elementId: ElementId(`w${n}`),
    }))
    const view = clusterInspectView({ ...detail, waitStates: waits }, NONE)
    expect(view.waitingAt).toHaveLength(100)
    expect(view.truncated).toEqual(["waitingAt: 100 of 102 shown"])
  })
})
