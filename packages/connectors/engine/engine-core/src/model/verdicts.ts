import { IncidentCauses, type IncidentCause } from "./incident-causes.js"
import type { Incident } from "./read-models.js"

export type EngineVerdict = "ok" | "warning" | "critical"

export interface VerdictThresholds {
  readonly criticalIncidents: number
  readonly criticalClusterSize: number
}

export interface VerdictInput {
  readonly openRootIncidents: number
  readonly largestCluster: number
  readonly findings?: readonly { readonly severity: Exclude<EngineVerdict, "ok"> }[]
}

interface CauseCount {
  readonly cause: IncidentCause
  count: number
}

export class Verdicts {
  static readonly DEFAULT_THRESHOLDS: VerdictThresholds = {
    criticalIncidents: 50,
    criticalClusterSize: 25,
  }

  static of(
    input: VerdictInput,
    thresholds: VerdictThresholds = Verdicts.DEFAULT_THRESHOLDS,
  ): EngineVerdict {
    const findings = input.findings ?? []
    if (
      Verdicts.incidentsAtThreshold(input, thresholds) ||
      findings.some((finding) => finding.severity === "critical")
    ) {
      return "critical"
    }
    return input.openRootIncidents > 0 || findings.length > 0 ? "warning" : "ok"
  }

  static incidentsAtThreshold(
    input: Pick<VerdictInput, "openRootIncidents" | "largestCluster">,
    thresholds: VerdictThresholds = Verdicts.DEFAULT_THRESHOLDS,
  ): boolean {
    return (
      input.openRootIncidents >= thresholds.criticalIncidents ||
      input.largestCluster >= thresholds.criticalClusterSize
    )
  }

  static largestCause(
    incidents: readonly Pick<Incident, "elementId" | "type" | "message">[],
  ): { readonly cause: IncidentCause; readonly count: number } | undefined {
    const counts = new Map<string, CauseCount>()
    for (const incident of incidents) {
      const cause = IncidentCauses.of(incident)
      const entry = counts.get(cause.key) ?? { cause, count: 0 }
      entry.count += 1
      counts.set(cause.key, entry)
    }
    let largest: CauseCount | undefined
    for (const entry of counts.values()) {
      if (largest === undefined || entry.count > largest.count) {
        largest = entry
      }
    }
    return largest
  }
}
