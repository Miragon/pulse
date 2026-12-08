import { ElementId, IncidentCauses, type VerdictThresholds } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { ClusterIncidentCounts } from "../../src/status/incident-counts.js"
import type { ClusterIncidentGroup } from "../../src/status/incident-groups.js"
import { StatusFindings } from "../../src/status/status-findings.js"
import { OPTIONS, THRESHOLDS } from "../support/status-rows.js"

const CAUSE = IncidentCauses.of({
  elementId: ElementId("chargePayment"),
  type: "JOB_NO_RETRIES",
  message: "Card declined",
})

const RULE = "critical at >=50 open root incidents or >=25 of one cause"

function findingsOf(
  counts: Partial<ClusterIncidentCounts>,
  more: {
    readonly groups?: readonly ClusterIncidentGroup[]
    readonly unknownKeys?: readonly string[]
    readonly thresholds?: VerdictThresholds
  } = {},
) {
  return StatusFindings.of({
    counts: { openRootIncidents: 0, atLeast: false, largestCluster: 0, ...counts },
    groups: more.groups ?? [],
    unknownKeys: more.unknownKeys ?? [],
    thresholds: more.thresholds ?? THRESHOLDS,
    criticalRule: OPTIONS.criticalRule,
  })
}

function group(count: number, more: Partial<ClusterIncidentGroup> = {}): ClusterIncidentGroup {
  return {
    processDefinitionKey: "pulse-order",
    activityId: "chargePayment",
    type: "JOB_NO_RETRIES",
    message: "Card declined for order 1",
    count,
    firstAt: "2026-11-30T11:00:00.000Z",
    lastAt: "2026-11-30T12:00:00.000Z",
    processInstanceIds: ["1"],
    ...more,
  }
}

describe("the findings of a cluster's status", () => {
  test("raise none below the thresholds with no incident group and no unknown key", () => {
    expect(findingsOf({ openRootIncidents: 49, largestCluster: 24, largestCause: CAUSE })).toEqual(
      [],
    )
  })

  test("raise the critical one from the open root incidents, with the largest cause scanned", () => {
    expect(findingsOf({ openRootIncidents: 50, largestCluster: 3, largestCause: CAUSE })).toEqual([
      {
        severity: "critical",
        code: "INCIDENTS_CRITICAL",
        message: `50 open root incidents, 3 of them JOB_NO_RETRIES at chargePayment: ${RULE}`,
      },
    ])
  })

  test("raise it from the largest cause, a lower bound named, one incident in the singular", () => {
    const [bySize] = findingsOf({ openRootIncidents: 30, largestCluster: 25, atLeast: true })
    const [one] = findingsOf(
      { openRootIncidents: 1, largestCluster: 1, largestCause: CAUSE },
      { thresholds: { criticalIncidents: 1, criticalClusterSize: 9 } },
    )

    expect(bySize?.message).toBe(`at least 30 open root incidents: ${RULE}`)
    expect(one?.message).toBe(
      "1 open root incident, 1 of them JOB_NO_RETRIES at chargePayment: critical at >=1 open root incidents or >=9 of one cause",
    )
  })

  test("raise a warning per group, its root cause where it has one, its tenant where it has one", () => {
    expect(
      findingsOf(
        {},
        {
          groups: [
            group(2, { tenantId: "tenant-a", rootCause: "ConnectException: down" }),
            group(1, { processDefinitionKey: "pulse-label", type: "IO_MAPPING_ERROR" }),
          ],
        },
      ),
    ).toEqual([
      {
        severity: "warning",
        code: "INCIDENTS",
        message:
          "1 IO_MAPPING_ERROR incident at pulse-label/chargePayment: Card declined for order 1",
      },
      {
        severity: "warning",
        code: "INCIDENTS",
        message:
          "2 JOB_NO_RETRIES incidents at pulse-order/chargePayment in tenant tenant-a: ConnectException: down",
      },
    ])
  })

  test("name a group's message read flat where it has no root cause", () => {
    const [finding] = findingsOf({}, { groups: [group(1, { message: "\n  Card\tdeclined  " })] })

    expect(finding?.message).toBe(
      "1 JOB_NO_RETRIES incident at pulse-order/chargePayment: Card declined",
    )
  })

  test("call a named key the cluster lists no process of not deployed", () => {
    expect(findingsOf({}, { unknownKeys: ["pulse-nowhere"] })).toEqual([
      {
        severity: "warning",
        code: "UNKNOWN_KEY",
        message: "process definition key pulse-nowhere is not deployed",
      },
    ])
  })

  test("put the critical first, then order by code and message", () => {
    const findings = findingsOf(
      { openRootIncidents: 60 },
      { groups: [group(2), group(1, { activityId: "a" })], unknownKeys: ["b-key", "a-key"] },
    )

    expect(findings.map(({ severity, code, message }) => `${severity} ${code} ${message}`)).toEqual(
      [
        `critical INCIDENTS_CRITICAL 60 open root incidents: ${RULE}`,
        "warning INCIDENTS 1 JOB_NO_RETRIES incident at pulse-order/a: Card declined for order 1",
        "warning INCIDENTS 2 JOB_NO_RETRIES incidents at pulse-order/chargePayment: Card declined for order 1",
        "warning UNKNOWN_KEY process definition key a-key is not deployed",
        "warning UNKNOWN_KEY process definition key b-key is not deployed",
      ],
    )
  })
})
