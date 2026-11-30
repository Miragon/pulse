import fc from "fast-check"
import { describe, expect, test } from "vitest"
import {
  ElementId,
  Verdicts,
  type EngineVerdict,
  type VerdictInput,
  type VerdictThresholds,
} from "../src/index.js"

const T: VerdictThresholds = { criticalIncidents: 10, criticalClusterSize: 4 }
const warning = { severity: "warning" } as const
const critical = { severity: "critical" } as const
const RANK: Readonly<Record<EngineVerdict, number>> = { ok: 0, warning: 1, critical: 2 }

const VERDICT_INPUT = fc.record({
  openRootIncidents: fc.nat(200),
  largestCluster: fc.nat(200),
  findings: fc.array(
    fc.constantFrom("warning" as const, "critical" as const).map((severity) => ({ severity })),
    { maxLength: 4 },
  ),
})

describe("Verdicts.of", () => {
  test.each<[string, VerdictInput, EngineVerdict]>([
    ["a quiet engine", { openRootIncidents: 0, largestCluster: 0 }, "ok"],
    [
      "a quiet engine without findings",
      { openRootIncidents: 0, largestCluster: 0, findings: [] },
      "ok",
    ],
    ["one open root incident", { openRootIncidents: 1, largestCluster: 1 }, "warning"],
    [
      "open root incidents one under the threshold",
      { openRootIncidents: 9, largestCluster: 3 },
      "warning",
    ],
    [
      "open root incidents at the threshold",
      { openRootIncidents: 10, largestCluster: 1 },
      "critical",
    ],
    ["one cause one under its threshold", { openRootIncidents: 3, largestCluster: 3 }, "warning"],
    ["one cause at its threshold", { openRootIncidents: 4, largestCluster: 4 }, "critical"],
    ["a large total with small causes", { openRootIncidents: 2000, largestCluster: 1 }, "critical"],
    [
      "a warning finding without incidents",
      { openRootIncidents: 0, largestCluster: 0, findings: [warning] },
      "warning",
    ],
    [
      "a critical finding without incidents",
      { openRootIncidents: 0, largestCluster: 0, findings: [critical] },
      "critical",
    ],
    [
      "a critical finding beside warnings",
      { openRootIncidents: 1, largestCluster: 1, findings: [warning, critical] },
      "critical",
    ],
  ])("judges %s", (_, input, verdict) => {
    expect(Verdicts.of(input, T)).toBe(verdict)
  })

  test("takes the defaults when no thresholds are given: 50 open root, 25 of one cause", () => {
    expect(Verdicts.DEFAULT_THRESHOLDS).toEqual({ criticalIncidents: 50, criticalClusterSize: 25 })
    expect(Verdicts.of({ openRootIncidents: 49, largestCluster: 24 })).toBe("warning")
    expect(Verdicts.of({ openRootIncidents: 50, largestCluster: 1 })).toBe("critical")
    expect(Verdicts.of({ openRootIncidents: 25, largestCluster: 25 })).toBe("critical")
  })

  test("never judges a busier engine better", () => {
    fc.assert(
      fc.property(VERDICT_INPUT, VERDICT_INPUT, (before, more) => {
        const busier: VerdictInput = {
          openRootIncidents: before.openRootIncidents + more.openRootIncidents,
          largestCluster: before.largestCluster + more.largestCluster,
          findings: [...before.findings, ...more.findings],
        }
        expect(RANK[Verdicts.of(busier, T)]).toBeGreaterThanOrEqual(RANK[Verdicts.of(before, T)])
      }),
    )
  })

  test("never judges an engine critical on lower bounds where its exact counts are not", () => {
    fc.assert(
      fc.property(VERDICT_INPUT, fc.nat(200), fc.nat(200), (exact, missed, missedOfOne) => {
        const lowerBound: VerdictInput = {
          ...exact,
          openRootIncidents: Math.max(0, exact.openRootIncidents - missed),
          largestCluster: Math.max(0, exact.largestCluster - missedOfOne),
        }
        if (Verdicts.of(lowerBound, T) === "critical") {
          expect(Verdicts.of(exact, T)).toBe("critical")
        }
      }),
    )
  })
})

describe("Verdicts.incidentsAtThreshold", () => {
  test("is the verdict's incident rule alone", () => {
    expect(Verdicts.incidentsAtThreshold({ openRootIncidents: 10, largestCluster: 0 }, T)).toBe(
      true,
    )
    expect(Verdicts.incidentsAtThreshold({ openRootIncidents: 9, largestCluster: 4 }, T)).toBe(true)
    expect(Verdicts.incidentsAtThreshold({ openRootIncidents: 9, largestCluster: 3 }, T)).toBe(
      false,
    )
    expect(Verdicts.incidentsAtThreshold({ openRootIncidents: 49, largestCluster: 24 })).toBe(false)
    expect(Verdicts.incidentsAtThreshold({ openRootIncidents: 49, largestCluster: 25 })).toBe(true)
  })
})

describe("Verdicts.largestCause", () => {
  const incident = (elementId: string, message: string) => ({
    elementId: ElementId(elementId),
    type: "JOB_NO_RETRIES",
    message,
  })

  test("counts one cause over messages that differ in volatile tokens only", () => {
    const largest = Verdicts.largestCause([
      incident("a", "x"),
      incident("book", "Timeout after 10 ms"),
      incident("book", "timeout after 20 ms"),
    ])
    expect(largest).toEqual({
      cause: {
        elementId: "book",
        type: "JOB_NO_RETRIES",
        signature: "timeout after <n> ms",
        key: "book::JOB_NO_RETRIES::timeout after <n> ms",
      },
      count: 2,
    })
  })

  test("keeps the first cause seen on a tie, a later larger one wins, none without incidents", () => {
    expect(Verdicts.largestCause([incident("a", "x"), incident("b", "x")])?.cause.elementId).toBe(
      "a",
    )
    expect(
      Verdicts.largestCause([incident("a", "x"), incident("b", "x"), incident("b", "x")]),
    ).toMatchObject({ cause: { elementId: "b" }, count: 2 })
    expect(Verdicts.largestCause([])).toBeUndefined()
  })
})
