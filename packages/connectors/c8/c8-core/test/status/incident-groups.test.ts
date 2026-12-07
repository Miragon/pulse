import type { Incident } from "@miragon/pulse-engine-core"
import { describe, expect, test, vi } from "vitest"
import { IncidentGroups } from "../../src/status/incident-groups.js"
import {
  at,
  incident,
  OPTIONS,
  SPACED_MESSAGES,
  serverCut,
  wholeMessage,
} from "../support/status-rows.js"

const { cutMessage } = OPTIONS

function groupsOf(...incidents: Incident[]) {
  return IncidentGroups.of(incidents, cutMessage)
}

const STACK = [
  "java.lang.IllegalStateException: the worker failed",
  "\tat io.miragon.shop.Worker.handle(Worker.java:42)",
  "Caused by: java.net.ConnectException: the card gateway is unreachable",
  "\tat io.miragon.shop.Gateway.connect(Gateway.java:7)",
].join("\n")

describe("the incident groups of a cluster's status", () => {
  test("group by process and cause, a message differing only in its numbers one cause, newest first", () => {
    const groups = groupsOf(incident(5), incident(1), incident(3), incident(2))

    expect(groups).toEqual([
      {
        processDefinitionKey: "pulse-order",
        activityId: "chargePayment",
        type: "JOB_NO_RETRIES",
        message: "Card declined for order 1",
        count: 4,
        firstAt: at(5),
        lastAt: at(1),
        processInstanceIds: ["8000001", "8000002", "8000003"],
      },
    ])
  })

  test("name an instance once and three at most", () => {
    const [group] = groupsOf(
      incident(1, { instanceId: "A" }),
      incident(2, { instanceId: "A" }),
      incident(3, { instanceId: "B" }),
    )

    expect(group?.processInstanceIds).toEqual(["A", "B"])
    expect(group?.count).toBe(3)
  })

  test("part a key's tenants, an element, a type and a message's words into groups of their own", () => {
    const groups = groupsOf(
      incident(1),
      incident(2, { tenantId: "tenant-a" }),
      incident(3, { process: "pulse-label" }),
      incident(4, { elementId: "renderLabel" }),
      incident(5, { type: "IO_MAPPING_ERROR" }),
      incident(6, { message: "Card refused" }),
    )

    expect(groups).toHaveLength(6)
    expect(groups.map(({ tenantId }) => tenantId)).toEqual([
      undefined,
      "tenant-a",
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    expect(groups[1]).not.toHaveProperty("rootCause")
    expect(groups[0]).not.toHaveProperty("tenantId")
  })

  test("order the largest first, then the newest, then by process, element, type and tenant", () => {
    const groups = groupsOf(
      incident(1, { process: "b" }),
      incident(1, { process: "a" }),
      incident(1, { process: "a", elementId: "z" }),
      incident(1, { process: "a", type: "Z_ERROR" }),
      incident(1, { process: "a", tenantId: "t" }),
      incident(0, { process: "c" }),
      incident(2, { process: "d" }),
      incident(3, { process: "d" }),
    )

    expect(
      groups.map((group) => [
        group.processDefinitionKey,
        group.activityId,
        group.type,
        group.tenantId,
      ]),
    ).toEqual([
      ["d", "chargePayment", "JOB_NO_RETRIES", undefined],
      ["c", "chargePayment", "JOB_NO_RETRIES", undefined],
      ["a", "chargePayment", "JOB_NO_RETRIES", undefined],
      ["a", "chargePayment", "JOB_NO_RETRIES", "t"],
      ["a", "chargePayment", "Z_ERROR", undefined],
      ["a", "z", "JOB_NO_RETRIES", undefined],
      ["b", "chargePayment", "JOB_NO_RETRIES", undefined],
    ])
  })

  test("take the newest incident of a group by its time, then its id", () => {
    const byTime = groupsOf(incident(2), incident(1))
    const byId = groupsOf(incident(8, { secondsAgo: 1 }), incident(7, { secondsAgo: 1 }))

    expect(byTime.map(({ message, count }) => [message, count])).toEqual([
      ["Card declined for order 1", 2],
    ])
    expect(byId.map(({ message, count }) => [message, count])).toEqual([
      ["Card declined for order 7", 2],
    ])
  })

  test("show a message as the surface cuts it, its root cause beside it where that differs", () => {
    const cut = vi.fn((message: string) => message.slice(0, 13))
    const [short] = IncidentGroups.of([incident(2), incident(1)], cut)
    const [stack] = groupsOf(incident(1, { message: STACK }))
    const [empty] = groupsOf(incident(1, { message: "" }))
    const [padded] = groupsOf(incident(1, { message: "\n  Card declined\t " }))

    expect(cut.mock.calls).toEqual([["Card declined for order 1"]])
    expect(short?.message).toBe("Card declined")
    expect(short?.rootCause).toBe("Card declined for order 1")
    expect(padded?.message).toBe("Card declined")
    expect(padded).not.toHaveProperty("rootCause")
    expect(stack?.message).toBe(STACK.replace(/\s+/g, " "))
    expect(stack?.rootCause).toBe("ConnectException: the card gateway is unreachable")
    expect(empty?.message).toBe("")
    expect(empty).not.toHaveProperty("rootCause")
  })

  test.each(SPACED_MESSAGES)(
    "name a root cause alike where the message is kept whole and where it is cut: %j",
    (message) => {
      const [whole] = IncidentGroups.of([incident(1, { message })], wholeMessage)
      const [cut] = IncidentGroups.of([incident(1, { message })], serverCut)

      expect(whole?.message).toBe(message)
      expect(whole?.rootCause).toBe(cut?.rootCause)
    },
  )

  test("leave a root cause out where it says the message read flat", () => {
    const groups = [" Failed  to\tconnect\n", "\n  Card declined\t "].map(
      (message) => IncidentGroups.of([incident(1, { message })], wholeMessage)[0],
    )

    expect(groups.map((group) => group?.rootCause)).toEqual([undefined, undefined])
    expect(groups.map((group) => group && IncidentGroups.causeOf(group))).toEqual([
      "Failed to connect",
      "Card declined",
    ])
  })

  test("name a group's root cause where it has one, else its message read flat", () => {
    const [stack] = IncidentGroups.of([incident(1, { message: STACK })], wholeMessage)
    const [blank] = IncidentGroups.of([incident(1, { message: " \n\t" })], wholeMessage)

    expect(stack && IncidentGroups.causeOf(stack)).toBe(
      "ConnectException: the card gateway is unreachable",
    )
    expect(blank && IncidentGroups.causeOf(blank)).toBe("")
    expect(IncidentGroups.flat("\tCard\r\n declined  ")).toBe("Card declined")
  })

  test("hold none for no incident", () => {
    expect(groupsOf()).toEqual([])
  })
})
