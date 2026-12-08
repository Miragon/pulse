import type { DefinitionSummary, Incident } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { ClusterJudgements } from "../../src/status/cluster-judgements.js"
import {
  incident,
  OPTIONS,
  processOf,
  SPACED_MESSAGES,
  serverCut,
  THRESHOLDS,
  wholeMessage,
} from "../support/status-rows.js"

const WORLD = [
  processOf("pulse-order", { running: 3, incidents: 1 }),
  processOf("pulse-label", { running: 1, incidents: 1 }),
  processOf("pulse-dispatch", { running: 1 }),
]

const SCANNED = [
  incident(1),
  incident(2, { process: "pulse-label", elementId: "renderLabel", message: "Printer offline" }),
]

function judged(
  definitions: readonly DefinitionSummary[],
  incidents: readonly Incident[],
  keys: readonly string[] = [],
) {
  return ClusterJudgements.judge({ definitions, keys, incidents, thresholds: THRESHOLDS }, OPTIONS)
}

const codesOf = (findings: readonly { readonly severity: string; readonly code: string }[]) =>
  findings.map(({ severity, code }) => `${severity} ${code}`)

describe("the judgement of a cluster", () => {
  test("warns of its open root incidents, a group and a finding per cause", () => {
    const judgement = judged(WORLD, SCANNED)

    expect(judgement.status).toBe("warning")
    expect(judgement.inScope).toEqual(WORLD)
    expect(judgement.counts).toEqual({
      openRootIncidents: 2,
      atLeast: false,
      largestCluster: 1,
      largestCause: expect.objectContaining({ elementId: "chargePayment" }) as unknown,
    })
    expect(judgement.groups.map(({ processDefinitionKey }) => processDefinitionKey)).toEqual([
      "pulse-order",
      "pulse-label",
    ])
    expect(codesOf(judgement.findings)).toEqual(["warning INCIDENTS", "warning INCIDENTS"])
  })

  test("is ok where no process holds an incident and no key is unknown", () => {
    const judgement = judged([processOf("pulse-order", { running: 2 })], [], ["pulse-order"])

    expect(judgement.status).toBe("ok")
    expect(judgement.findings).toEqual([])
    expect(judgement.counts).toEqual({ openRootIncidents: 0, atLeast: false, largestCluster: 0 })
  })

  test("judges, finds and calls nothing not deployed where the cluster lists no process", () => {
    const judgement = judged([], SCANNED, ["pulse-nowhere"])

    expect(judgement.status).toBeNull()
    expect(judgement.findings).toEqual([])
    expect(judgement.inScope).toEqual([])
    expect(judgement.groups).toHaveLength(2)
    expect(judgement.counts).toMatchObject({ openRootIncidents: 2, atLeast: true })
  })

  test("counts a process at least the incidents scanned of it, a lower bound then", () => {
    const scanned = [incident(1), incident(2), incident(3)]
    const judgement = judged(WORLD, scanned)

    expect(judgement.inScope[0]).toEqual({ ...WORLD[0], incidents: 3, incidentsAtLeast: true })
    expect(judgement.inScope.slice(1)).toEqual(WORLD.slice(1))
    expect(judgement.counts).toMatchObject({ openRootIncidents: 4, atLeast: true })
  })

  test("keeps a process's count where the scan holds as many or fewer", () => {
    const listed = [processOf("pulse-order", { incidents: 1, incidentsAtLeast: true })]

    expect(judged(listed, [incident(1)]).inScope).toEqual(listed)
    expect(judged(listed, [incident(1)]).counts.atLeast).toBe(true)
  })

  test("adds the incidents of a process the list lacks yet, a lower bound", () => {
    const judgement = judged(WORLD, [...SCANNED, incident(3, { process: "pulse-new" })])

    expect(judgement.counts).toMatchObject({ openRootIncidents: 3, atLeast: true })
    expect(judgement.inScope).toEqual(WORLD)
  })

  test("tells a key's tenants apart", () => {
    const tenants = [
      processOf("pulse-order", { running: 1 }),
      processOf("pulse-order", { running: 1, incidents: 1, tenantId: "tenant-a" }),
      processOf("pulse-order", { running: 1, tenantId: "tenant-b" }),
    ]
    const judgement = judged(tenants, [incident(1, { tenantId: "tenant-a" })])
    const unlisted = judged(tenants.slice(0, 2), [incident(2, { tenantId: "tenant-b" })])

    expect(judgement.inScope.map(({ incidents }) => incidents)).toEqual([0, 1, 0])
    expect(judgement.counts).toMatchObject({ openRootIncidents: 1, atLeast: false })
    expect(unlisted.counts).toMatchObject({ openRootIncidents: 2, atLeast: true })
  })

  test("judges the named processes alone and calls a key it lists no process of not deployed", () => {
    const judgement = judged(WORLD, [incident(1)], ["pulse-order", "pulse-nowhere"])

    expect(judgement.inScope.map(({ latest }) => latest.bpmnProcessId)).toEqual(["pulse-order"])
    expect(judgement.counts.openRootIncidents).toBe(1)
    expect(judgement.findings.map(({ message }) => message)).toContain(
      "process definition key pulse-nowhere is not deployed",
    )
  })

  test("knows a key from its scanned incidents where the list lacks it", () => {
    const judgement = judged(WORLD, [incident(1, { process: "pulse-new" })], ["pulse-new"])

    expect(codesOf(judgement.findings)).toEqual(["warning INCIDENTS"])
    expect(judgement.inScope).toEqual([])
  })

  test("finds the first groups the options name, cut as they say, and is critical by the thresholds", () => {
    const many = Array.from({ length: 12 }, (_, n) => incident(n, { elementId: `task${n}` }))
    const judgement = ClusterJudgements.judge(
      {
        definitions: WORLD,
        keys: [],
        incidents: many,
        thresholds: { ...THRESHOLDS, criticalIncidents: 12 },
      },
      { ...OPTIONS, maxGroups: 4, cutMessage: (message) => message.slice(0, 4) },
    )

    expect(judgement.groups).toHaveLength(12)
    expect(new Set(judgement.groups.map(({ message }) => message))).toEqual(new Set(["Card"]))
    expect(codesOf(judgement.findings)).toEqual([
      "critical INCIDENTS_CRITICAL",
      ...Array.from({ length: 4 }, () => "warning INCIDENTS"),
    ])
    expect(judgement.status).toBe("critical")
  })
})

describe("a cluster's judgement on surfaces that cut a message apart", () => {
  test("finds and groups alike where each message is kept whole and where it is cut", () => {
    const scanned = SPACED_MESSAGES.map((message, n) =>
      incident(n + 1, { elementId: `task${n}`, message }),
    )
    const input = { definitions: WORLD, keys: [], incidents: scanned, thresholds: THRESHOLDS }
    const whole = ClusterJudgements.judge(input, { ...OPTIONS, cutMessage: wholeMessage })
    const cut = ClusterJudgements.judge(input, { ...OPTIONS, cutMessage: serverCut })
    const withoutMessage = (group: object) =>
      Object.fromEntries(Object.entries(group).filter(([key]) => key !== "message"))

    expect(whole.groups).toHaveLength(SPACED_MESSAGES.length)
    expect(whole.findings).toEqual(cut.findings)
    expect(whole.groups.map(withoutMessage)).toEqual(cut.groups.map(withoutMessage))
  })
})

describe("a cluster's processes beside its scan", () => {
  test("count each at least its scanned incidents, by key and tenant", () => {
    const listed = [processOf("pulse-order"), processOf("pulse-order", { tenantId: "tenant-a" })]

    expect(
      ClusterJudgements.countingScanned(listed, [
        incident(1),
        incident(2, { tenantId: "tenant-a" }),
      ]),
    ).toEqual([
      { ...listed[0], incidents: 1, incidentsAtLeast: true },
      { ...listed[1], incidents: 1, incidentsAtLeast: true },
    ])
  })

  test("name the scanned incidents of a process the list lacks", () => {
    const unlisted = incident(2, { process: "pulse-order", tenantId: "tenant-b" })

    expect(
      ClusterJudgements.unlistedIncidents([processOf("pulse-order")], [incident(1), unlisted]),
    ).toEqual([unlisted])
  })
})
