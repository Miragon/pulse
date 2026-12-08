/**
 * The rule that holds `pulse status` of the live cluster to c8-core's recording (status-form.ts)
 * sets aside what a run gives anew and nothing else: a run that differs from the recording in that
 * alone holds; a count, a lower bound, a `null`, a group, its message or instances, a finding, the
 * verdict, an unread key or a cut that differs fails; and a url, version, latency, time or key the
 * run did not give is named. Without Docker.
 */

import { describe, expect, it } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { formOf, runProblems } from "./status-form.js"

/** The parts of a cluster's `pulse status` a plant changes. */
interface Status {
  engine: { url: string; version: string; latencyMs: number }
  status: string | null
  findings: { message: string }[]
  definitions: { failedJobs: number | null }[]
  incidents: {
    count: number
    firstAt: string
    lastAt: string
    processInstanceIds: string[]
    rootCause?: string
  }[]
  rootIncidentsTotal: number
  tasks: { open: number; openAtLeast?: true } | null
  unread: string[]
  truncated?: unknown
}

const RECORDED = C8_STATUS_ENGINE.expected.cliStatus
const HOUR_MS = 3_600_000
const RUN = {
  url: "http://localhost:32771/v2",
  version: "8.9.28",
  since: Date.parse(C8_STATUS_ENGINE.asOf) + HOUR_MS - 60_000,
  until: Date.parse(C8_STATUS_ENGINE.asOf) + HOUR_MS,
}

const anHourLater = (time: string) => new Date(Date.parse(time) + HOUR_MS).toISOString()

/** The recording's status as a run an hour later on 8.9.28 gives it: what a run gives anew changed. */
function liveRun(): Status {
  const live = structuredClone(RECORDED) as Status
  live.engine = { url: RUN.url, version: RUN.version, latencyMs: 17 }
  for (const group of live.incidents) {
    group.firstAt = anHourLater(group.firstAt)
    group.lastAt = anHourLater(group.lastAt)
    group.processInstanceIds = group.processInstanceIds.map((key) => String(BigInt(key) + 9n))
  }
  return live
}

const PLANTS: readonly (readonly [string, (status: Status) => void])[] = [
  ["a process's jobs without retries", (status) => (status.definitions[0]!.failedJobs = 2)],
  [
    "a count read where the recording could not, or the other way",
    (status) => (status.tasks = null),
  ],
  ["a lower bound", (status) => (status.tasks!.openAtLeast = true)],
  ["the open root incidents", (status) => (status.rootIncidentsTotal = 3)],
  ["a group's count", (status) => (status.incidents[0]!.count = 2)],
  ["a group's root cause", (status) => delete status.incidents[0]!.rootCause],
  ["a group's number of instances", (status) => status.incidents[0]!.processInstanceIds.push("1")],
  ["a group left out", (status) => status.incidents.pop()],
  ["the order of the groups", (status) => status.incidents.reverse()],
  ["a finding", (status) => (status.findings[0]!.message += " twice")],
  ["the verdict", (status) => (status.status = "critical")],
  ["an unread key", (status) => status.unread.shift()],
  ["a cut", (status) => (status.truncated = { incidents: 1 })],
]

describe("the rule that holds a live status to the recording", () => {
  it("holds a run that differs from the recording in what a run gives anew alone", () => {
    expect(runProblems(liveRun(), RUN)).toEqual([])
    expect(formOf(liveRun())).toEqual(formOf(RECORDED))
  })

  it.each(PLANTS)("fails on %s", (_name, plant) => {
    const live = liveRun()
    plant(live)
    expect(formOf(live)).not.toEqual(formOf(RECORDED))
  })

  it("names a url, version, latency, time or key the run did not give", () => {
    const live = liveRun()
    live.engine = { url: "http://localhost:1/v2", version: "8.10.9", latencyMs: 2.5 }
    const [label, order] = live.incidents
    label!.firstAt = "2026-01-01T00:00:00.000Z"
    order!.firstAt = order!.lastAt
    order!.lastAt = new Date(RUN.since).toISOString()
    order!.processInstanceIds = ["ORD-1002"]
    expect(runProblems(live, RUN)).toEqual([
      "engine.url is http://localhost:1/v2, not http://localhost:32771/v2",
      "engine.version is 8.10.9",
      "engine.latencyMs is 2.5",
      `the group at pulse-label/Activity_RenderLabel: 2026-01-01T00:00:00.000Z to ${label!.lastAt} lies outside the run`,
      `the group at pulse-order/Activity_ChargePayment: its first time ${order!.firstAt} follows its last`,
      "the group at pulse-order/Activity_ChargePayment: ORD-1002 are no keys",
    ])
  })
})
