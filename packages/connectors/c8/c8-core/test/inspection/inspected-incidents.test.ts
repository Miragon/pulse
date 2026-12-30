import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { InspectedIncidents } from "../../src/inspection/inspected-incidents.js"
import { at, bareIncidentOf, incidentOf, LABEL, ORDER } from "../support/inspected-detail.js"

const TRACE =
  "java.lang.IllegalStateException: no card\n\tat x.Y(Y.java:1)\nCaused by: x.Gone: card gateway"
const lines = (text: string) => text.split("\n")

describe("InspectedIncidents", () => {
  it("orders them by time, then by id", () => {
    const incidents = [incidentOf("b", 1, ""), incidentOf("c", 0, ""), incidentOf("a", 1, "")]
    expect(InspectedIncidents.byTime(incidents).map(({ id }) => id)).toStrictEqual(["c", "a", "b"])
    expect(incidents.map(({ id }) => id)).toStrictEqual(["b", "c", "a"])
  })

  it("shows the first line, the root cause where it says more, and the whole text where asked", () => {
    const incident = { ...incidentOf("7", 1, TRACE), job: { id: "51", type: "charge" } }
    const shown = {
      id: "7",
      type: "JOB_NO_RETRIES",
      activityId: "charge",
      message: "java.lang.IllegalStateException: no card",
      rootCause: "Gone: card gateway",
      jobId: "51",
      since: at(1),
    }
    expect(InspectedIncidents.of(incident, ORDER, {})).toStrictEqual(shown)
    expect(InspectedIncidents.of(incident, ORDER, { stacktrace: lines })).toStrictEqual({
      ...shown,
      stacktrace: lines(TRACE),
    })
  })

  it("names the instance it lies in where that is one the inspected instance called", () => {
    const called = { ...incidentOf("7", 1, "failed"), instanceId: InstanceId(LABEL) }
    expect(InspectedIncidents.of(called, ORDER, {})).toMatchObject({ processInstanceId: LABEL })
    expect(InspectedIncidents.of(called, LABEL, {})).not.toHaveProperty("processInstanceId")
  })

  it.each(["failed", " failed ", "failed  to   charge", "failed\n", "failed\r\n  "])(
    "repeats %j neither as a root cause nor as a stack trace",
    (message) => {
      const shown = InspectedIncidents.of(incidentOf("7", 1, message), ORDER, { stacktrace: lines })
      expect(shown.message).toBe(message.split(/\r?\n/)[0])
      expect(shown).not.toHaveProperty("rootCause")
      expect(shown).not.toHaveProperty("stacktrace")
    },
  )

  it("keeps a blank first line as the message and names the cause below it", () => {
    const flat = (line: string) => line.trim()
    const shown = InspectedIncidents.of(incidentOf("7", 1, "  \nReal error"), ORDER, {
      cutMessage: flat,
    })
    expect(shown).toMatchObject({ message: "", rootCause: "Real error" })
  })

  it("leaves out a message the surface cuts to none", () => {
    const shown = InspectedIncidents.of(incidentOf("7", 1, "failed"), ORDER, {
      cutMessage: () => undefined,
    })
    expect(shown).not.toHaveProperty("message")
    expect(shown.rootCause).toBe("failed")
  })

  it("reads an incident without details by its message", () => {
    const shown = InspectedIncidents.of(bareIncidentOf("7", 1, TRACE), ORDER, { stacktrace: lines })
    expect(shown).not.toHaveProperty("rootCause")
    expect(shown.stacktrace).toStrictEqual(lines(TRACE))
  })
})
