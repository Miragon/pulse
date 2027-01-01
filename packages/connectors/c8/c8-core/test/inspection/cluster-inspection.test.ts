import { ElementId, InstanceId, TaskId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { ClusterInspection } from "../../src/inspection/cluster-inspection.js"
import {
  at,
  calledOf,
  detailOf,
  incidentOf,
  LABEL,
  ORDER,
  readJson,
  variableOf,
} from "../support/inspected-detail.js"

describe("ClusterInspection", () => {
  it("answers a running instance with what was asked for alone", () => {
    expect(ClusterInspection.of(detailOf())).toStrictEqual({
      id: ORDER,
      definition: { key: "order", version: 3, id: "1" },
      state: "ACTIVE",
      waitingAt: [],
      incidents: [],
      children: [],
      unread: [],
    })
  })

  it("names an ended instance's times, tenant and caller, its root unread, and no children", () => {
    const { definition } = detailOf().instance
    const view = ClusterInspection.of(
      detailOf(
        { calledInstances: [calledOf("12", LABEL, "print")] },
        {
          id: LABEL,
          businessKey: "ORD-1",
          definition: { ...definition, name: "Order", tenantId: TenantId("eu") },
          state: "terminated",
          startedAt: at(0),
          endedAt: at(90),
          parentInstanceId: ORDER,
        },
      ),
    )
    expect(view).toStrictEqual({
      id: LABEL,
      businessKey: "ORD-1",
      definition: { key: "order", version: 3, name: "Order", tenantId: "eu", id: "1" },
      state: "TERMINATED",
      startTime: at(0),
      endTime: at(90),
      durationMs: 90_000,
      parentId: ORDER,
      rootId: null,
      waitingAt: [],
      incidents: [],
      unread: ["rootId", "deleteReason"],
    })
  })

  it("tells no duration of an instance whose end is unknown, and none below zero", () => {
    expect(ClusterInspection.of(detailOf({}, { startedAt: at(1) }))).not.toHaveProperty(
      "durationMs",
    )
    expect(ClusterInspection.of(detailOf({}, { endedAt: at(1) }))).not.toHaveProperty("durationMs")
    expect(
      ClusterInspection.of(detailOf({}, { startedAt: at(2), endedAt: at(1) })).durationMs,
    ).toBe(0)
  })

  it("orders the running called instances by depth, process and id, a circle walked once", () => {
    const { children } = ClusterInspection.of(
      detailOf({
        calledInstances: [
          calledOf("9", "3", "a"),
          calledOf("5", ORDER, "b", "suspended"),
          calledOf("3", ORDER, "a"),
          { ...calledOf("2", ORDER, "b"), tenantId: TenantId("eu") },
          calledOf("4", ORDER, "a", "completed"),
        ],
      }),
    )
    expect(children).toStrictEqual([
      { id: "3", parentId: ORDER, key: "a", state: "ACTIVE" },
      { id: "2", parentId: ORDER, key: "b", tenantId: "eu", state: "ACTIVE" },
      { id: "5", parentId: ORDER, key: "b", state: "SUSPENDED" },
      { id: "9", parentId: "3", key: "a", state: "ACTIVE" },
    ])
    const circle = detailOf({ calledInstances: [calledOf("8", "7", "a"), calledOf("7", "8", "a")] })
    expect(ClusterInspection.of(circle).children?.map(({ id }) => id)).toStrictEqual(["7", "8"])
  })

  it("shows waits and incidents in the surface's words, those of a called instance as such", () => {
    const view = ClusterInspection.of(
      detailOf({
        waitStates: [
          { instanceId: ORDER, elementId: ElementId("own"), kind: "signal" },
          { instanceId: LABEL, elementId: ElementId("called"), kind: "signal" },
        ],
        incidents: [
          { ...incidentOf("8", 2, "late\nmore"), instanceId: LABEL },
          incidentOf("7", 1, "early"),
        ],
      }),
      { cutMessage: (line) => line.slice(0, 2), stacktrace: (text) => text.split("\n") },
    )
    expect(view.waitingAt).toStrictEqual([
      { activityId: "own", activityType: null, kind: "signal" },
      { processInstanceId: LABEL, activityId: "called", activityType: null, kind: "signal" },
    ])
    const own = { type: "JOB_NO_RETRIES", activityId: "charge" }
    expect(view.incidents).toStrictEqual([
      { id: "7", ...own, message: "ea", rootCause: "early", since: at(1) },
      {
        id: "8",
        ...own,
        processInstanceId: LABEL,
        message: "la",
        rootCause: "late",
        since: at(2),
        stacktrace: ["late", "more"],
      },
    ])
  })

  it("reads the own scope's variables by name, a cut or changed one with its marks", () => {
    const local = { kind: "element", elementId: ElementId("task") } as const
    const variables = [
      variableOf("big", "42"),
      variableOf("amount", "250"),
      { ...variableOf("aLocal", "1"), scope: local },
      variableOf("cut", '"abc', true),
    ]
    const asked = {
      variables: {
        readJson: (text: string) => ({ ...readJson(text), changed: text === "42" }),
      },
    }
    const view = ClusterInspection.of(detailOf({ variables }), asked)
    expect(Object.entries(view.variables ?? {})).toStrictEqual([
      ["amount", 250],
      ["big", { value: 42, valueJson: "42" }],
      ["cut", { value: "abc", truncated: true }],
    ])
    expect(view).not.toHaveProperty("truncated")
  })

  it("lists the steps of the path", () => {
    const path = [
      { elementId: ElementId("start"), startedAt: at(0), endedAt: at(1), canceled: false },
      {
        elementId: ElementId("charge"),
        elementName: "Charge",
        startedAt: at(1),
        endedAt: at(3),
        canceled: true,
      },
      { elementId: ElementId("ship"), startedAt: at(3), canceled: false },
    ]
    const view = ClusterInspection.of(detailOf({ path }), { history: true })
    expect(view.timeline).toStrictEqual([
      {
        activityId: "start",
        activityType: null,
        startTime: at(0),
        endTime: at(1),
        durationMs: 1000,
      },
      {
        activityId: "charge",
        activityName: "Charge",
        activityType: null,
        startTime: at(1),
        endTime: at(3),
        durationMs: 2000,
        canceled: true,
      },
      { activityId: "ship", activityType: null, startTime: at(3) },
    ])
  })
})

describe("ClusterInspection: its cuts", () => {
  const LISTS = detailOf({
    waitStates: ["a", "b", "c"].map((elementId) => ({
      instanceId: InstanceId("10"),
      elementId: ElementId(elementId),
      kind: "timer" as const,
    })),
    incidents: ["c", "b", "a"].map((id, second) => incidentOf(id, second, "failed")),
    variables: ["c", "b", "a"].map((name) => variableOf(name, "1")),
    path: ["a", "b", "c"].map((id, second) => ({
      elementId: ElementId(id),
      startedAt: at(second),
      canceled: false,
    })),
    truncated: { path: true, incidents: true, waitStates: true, variables: true },
  })
  const ASKED = { history: true, variables: { readJson } }
  const EVERY = { waitingAt: 9, incidents: 9, variables: 9, timeline: 9 }

  it("shows every row where the surface sets no limit, and names the cluster's own cuts", () => {
    const view = ClusterInspection.of(LISTS, ASKED)
    expect(view.waitingAt).toHaveLength(3)
    expect(view.incidents.map(({ id }) => id)).toStrictEqual(["c", "b", "a"])
    expect(Object.keys(view.variables ?? {})).toStrictEqual(["a", "b", "c"])
    expect(view.timeline).toHaveLength(3)
    expect(view.truncated).toStrictEqual([
      "waitingAt, children: the cluster read part of the tree's waits and called instances",
      "incidents: the cluster holds more than it handed over",
      "variables: the cluster read part of them",
      "timeline: the cluster read the newest steps of the path",
    ])
  })

  it("shows the first rows, of the path the newest, and names each cut beside the cluster's", () => {
    const most = { waitingAt: 2, incidents: 1, variables: 2, timeline: 2 }
    const view = ClusterInspection.of(LISTS, { ...ASKED, most })
    expect(view.waitingAt.map(({ activityId }) => activityId)).toStrictEqual(["a", "b"])
    expect(view.incidents.map(({ id }) => id)).toStrictEqual(["c"])
    expect(Object.keys(view.variables ?? {})).toStrictEqual(["a", "b"])
    expect(view.timeline?.map(({ activityId }) => activityId)).toStrictEqual(["b", "c"])
    expect(view.truncated).toStrictEqual([
      "waitingAt: 2 of 3 shown",
      "incidents: 1 of 3 shown",
      "waitingAt, children: the cluster read part of the tree's waits and called instances",
      "incidents: the cluster holds more than it handed over",
      "variables: 2 of 3 shown",
      "variables: the cluster read part of them",
      "timeline: the newest 2 of 3 entries shown",
      "timeline: the cluster read the newest steps of the path",
    ])
  })

  it("names unread what the shown waits lack, not what a wait cut away lacks", () => {
    const waitStates = [
      { instanceId: ORDER, elementId: ElementId("a"), kind: "userTask", taskId: TaskId("7") },
      { instanceId: ORDER, elementId: ElementId("b"), kind: "timer" },
    ] as const
    const unreadOf = (waitingAt: number) =>
      ClusterInspection.of(detailOf({ waitStates }), { most: { ...EVERY, waitingAt } }).unread
    expect(unreadOf(1)).not.toContain("waitingAt.dueDate")
    expect(unreadOf(2)).toContain("waitingAt.dueDate")
  })

  it("names no cut where a list is as long as its limit", () => {
    const whole = { path: false, incidents: false, waitStates: false, variables: false }
    const most = { waitingAt: 3, incidents: 3, variables: 3, timeline: 3 }
    const view = ClusterInspection.of({ ...LISTS, truncated: whole }, { ...ASKED, most })
    expect(view.timeline).toHaveLength(3)
    expect(view).not.toHaveProperty("truncated")
  })
})
