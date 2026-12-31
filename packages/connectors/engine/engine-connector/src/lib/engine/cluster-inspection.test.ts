/**
 * What the server binds of c8-core's inspection of a Camunda 8 cluster's instance (#963): the
 * limits of its lists, 10 incidents, 100 waits, variables and steps, each cut named in `truncated`,
 * an incident's message in one line of 300 characters, its whole text condensed and bounded, and a
 * variable's value cut at 2,000 characters, an integer beyond 2^53 its digits. The view itself is
 * c8-core's (its test/inspection), held on the wire by the tool's goldens.
 */

import { describe, expect, it } from "vitest"
import {
  ElementId,
  type Incident,
  IncidentId,
  type InstanceDetail,
  InstanceId,
  IsoTimestamp,
  type Variable,
} from "@miragon/pulse-engine-core"
import { worldRuntime } from "../../data/cluster-incidents.test-support.js"
import { clusterInspectView } from "./cluster-inspection.js"

const ALL = { includeVariables: true, includeHistory: true, includeStacktraces: true }
const NONE = {}

/** The kit world's detail of `instance` (`fake-DSP-3001`, say). */
async function detailOf(instance: string): Promise<InstanceDetail> {
  const detail = await worldRuntime().getInstanceDetail(InstanceId(instance))
  if (detail === undefined) throw new Error(`no ${instance} in the kit's world`)
  return detail
}

const CALLER = "fake-DSP-3001"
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

describe("a cluster's instance in the server's cuts", () => {
  it("shows the first 10 root incidents oldest first, each message's first line, its root cause where it says more", async () => {
    const detail = await detailOf(CALLER)
    const trace =
      "java.lang.IllegalStateException: no card\n\tat x.Y(Y.java:1)\nCaused by: x.Gone: card gateway"
    const incidents = [
      ...Array.from({ length: 11 }, (_, n) => incidentAt(detail, 12 - n)),
      {
        ...incidentAt(detail, 0, trace),
        details: {
          kind: "errorMessage" as const,
          text: trace,
          truncated: false,
          rootCause: "Gone: card gateway",
        },
      },
    ]
    const view = clusterInspectView({ ...detail, incidents }, NONE)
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
      { includeVariables: true },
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
      "waitingAt.since",
      "children.version",
      "children.businessKey",
      "timeline.activityType",
      "timeline.assignee",
      "timeline.calledProcessInstanceId",
      "timeline.incidents",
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
