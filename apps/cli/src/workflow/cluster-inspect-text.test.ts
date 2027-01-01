/**
 * The table format of `pulse inspect` on a cluster: where the instance waits by kind, its
 * incidents, the instances it called and its variables, the state as exported, and what the cluster
 * did not read or cut; an ended instance with its path and next step; every value as it is, and
 * ids whole on a narrow terminal.
 */

import { describe, expect, it } from "vitest"
import {
  ENDED_INSTANCE,
  LABEL,
  ORDER,
  ORDER_INSTANCE,
} from "../../test/support/cluster-inspection.js"
import type { ClusterWait } from "../engine-port/cluster-inspection.js"
import { clusterInstanceText } from "./cluster-inspect-text.js"

const linesOf = (view: Parameters<typeof clusterInstanceText>[0], width = 200) =>
  clusterInstanceText(view, width)
    .split("\n")
    .map((line) => line.trimEnd())

/** The DETAIL and ID a wait shows. */
function rowOf(wait: Partial<ClusterWait>): string {
  const shown = { activityId: "A", activityType: null, kind: "other", ...wait }
  const lines = linesOf({ ...ORDER_INSTANCE, waitingAt: [shown], next: [] })
  return lines[lines.indexOf("Waiting at:") + 2]?.replace(/\s+/g, " ") ?? ""
}

describe("pulse inspect on a cluster as a table", () => {
  it("prints a running instance with its waits, incidents, called instances and variables", () => {
    expect(linesOf({ ...ORDER_INSTANCE, truncated: ["incidents: cut"], next: [] })).toEqual([
      `Process instance  ${ORDER}`,
      "State             ACTIVE",
      "Definition        pulse-order v2 (Order fulfillment)",
      "Business key      ORD-1001",
      "Started           2026-12-15T22:29:29.731Z",
      "Read              as exported: a new wait or incident may show on a later run only",
      "",
      "Waiting at:",
      "ACTIVITY              KIND        ID                DETAIL                                      INSTANCE",
      "Event_Paid            message                       payment-received, correlation key ORD-1001",
      `Activity_RenderLabel  workerTask  2251799813685378  type render-label, retries 0                ${LABEL}`,
      "",
      "Incidents:",
      "TYPE            ACTIVITY              ROOT CAUSE                     INSTANCE",
      `JOB_NO_RETRIES  Activity_RenderLabel  ConnectException: unreachable  ${LABEL}`,
      "",
      "Called instances:",
      "ID                KEY          STATE   PARENT",
      `${LABEL}  pulse-label  ACTIVE  ${ORDER}`,
      "",
      "Variables:",
      "NAME     VALUE",
      "orderId  ORD-1001",
      "total    9007199254740993",
      "",
      "Unread     waitingAt.activityType, children.version",
      "Truncated  incidents: cut",
      "",
    ])
  })

  it("prints an ended instance with its path, its caller and the next step", () => {
    const timeline = [
      {
        activityId: "Event_Start",
        activityType: null,
        startTime: "2026-12-15T22:29:29.731Z",
        durationMs: 1_500,
      },
      {
        activityId: "Activity_Pack",
        activityType: null,
        startTime: "2026-12-15T22:29:31.231Z",
        canceled: true,
      },
    ] as const
    const next = [`pulse inspect ${ORDER} --history`]
    expect(linesOf({ ...ENDED_INSTANCE, parentId: LABEL, timeline, next })).toEqual([
      `Process instance  ${ORDER}`,
      "State             COMPLETED",
      "Definition        pulse-order v2 (Order fulfillment)",
      "Started           2026-12-15T22:29:29.731Z",
      "Ended             2026-12-15T22:31:00.000Z",
      `Parent            ${LABEL}`,
      "Read              as exported: a new wait or incident may show on a later run only",
      "",
      "Timeline:",
      "#  ACTIVITY       START                     DURATION  NOTE",
      "1  Event_Start    2026-12-15T22:29:29.731Z  1.5s",
      "2  Activity_Pack  2026-12-15T22:29:31.231Z            canceled",
      "",
      "Unread  timeline.activityType",
      "",
      "Next:",
      `  pulse inspect ${ORDER} --history`,
      "",
    ])
  })

  it("prints every value whole, an object with a type as the data it is, and each list cut", () => {
    const values = Object.fromEntries(Array.from({ length: 12 }, (_, at) => [`v${at}`, at]))
    const variables = { card: { type: "visa" }, shape: { type: "circle", value: 5 }, ...values }
    const truncated = ["incidents: cut", "variables: cut"]
    const lines = linesOf({ ...ORDER_INSTANCE, variables, truncated, next: [] })
    expect(lines).toContain('card   {"type":"visa"}')
    expect(lines).toContain('shape  {"type":"circle","value":5}')
    expect(lines).toContain("v11    11")
    expect(lines).toContain("Truncated  incidents: cut; variables: cut")
  })

  it("keeps to the terminal's width, the ids to copy whole", () => {
    const WIDTH = 44
    const task = "2251799813685999"
    const long = "a".repeat(80)
    const lines = linesOf(
      {
        ...ORDER_INSTANCE,
        waitingAt: [
          { kind: "userTask", activityId: long, activityType: null, taskId: task, assignee: long },
        ],
        incidents: ORDER_INSTANCE.incidents.map((one) => ({ ...one, rootCause: long })),
        children: [{ id: LABEL, parentId: ORDER, key: long, state: "ACTIVE" }],
        variables: { long },
        next: [],
      },
      WIDTH,
    )
    const from = lines.indexOf("Waiting at:")
    const to = lines.findIndex((line) => line.startsWith("Unread"))
    const tables = lines.slice(from, to)
    expect(Math.max(...tables.map((line) => line.length))).toBeLessThanOrEqual(WIDTH)
    expect(tables.join("\n")).toContain(` ${task} `)
    expect(tables.join("\n")).toMatch(new RegExp(`^${LABEL} `, "m"))
  })

  it.each([
    [{ kind: "userTask", taskId: "7", assignee: "alice" }, "A userTask 7 assignee alice"],
    [{ kind: "userTask", taskId: "7", activityName: "Approve" }, "A userTask 7 Approve"],
    [{ kind: "workerTask", taskType: "charge" }, "A workerTask type charge"],
    [{ kind: "asyncContinuation", retries: 3 }, "A asyncContinuation retries 3"],
    [{ kind: "timer", dueDate: "2026-12-31" }, "A timer due 2026-12-31"],
    [{ kind: "timer", attachedTo: "B" }, "A (on B) timer"],
    [{ kind: "message", eventName: "paid" }, "A message paid"],
    [{ kind: "signal", eventName: "stop" }, "A signal stop"],
    [{ kind: "other", description: "a call activity" }, "A other a call activity"],
  ])("of a wait %j shows %s", (wait, row) => {
    expect(rowOf(wait)).toBe(row)
  })
})
