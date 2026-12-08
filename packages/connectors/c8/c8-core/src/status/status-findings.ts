import { Verdicts, type VerdictThresholds } from "@miragon/pulse-engine-core"
import type { ClusterIncidentCounts } from "./incident-counts.js"
import { type ClusterIncidentGroup, IncidentGroups } from "./incident-groups.js"
import { TextOrder } from "./text-order.js"

export interface ClusterFinding {
  readonly severity: "critical" | "warning"
  readonly code: "INCIDENTS_CRITICAL" | "INCIDENTS" | "UNKNOWN_KEY"
  readonly message: string
}

interface StatusFindingInput {
  readonly counts: ClusterIncidentCounts
  readonly groups: readonly ClusterIncidentGroup[]
  readonly unknownKeys: readonly string[]
  readonly thresholds: VerdictThresholds
  readonly criticalRule: (thresholds: VerdictThresholds) => string
}

const SEVERITY_ORDER = ["critical", "warning"] as const

export class StatusFindings {
  static of(input: StatusFindingInput): ClusterFinding[] {
    return [
      ...StatusFindings.atThreshold(input),
      ...input.groups.map((group) => StatusFindings.ofGroup(group)),
      ...input.unknownKeys.map((key) => StatusFindings.ofKey(key)),
    ].sort((left, right) => StatusFindings.compare(left, right))
  }

  private static atThreshold(input: StatusFindingInput): ClusterFinding[] {
    const { counts, thresholds } = input
    if (!Verdicts.incidentsAtThreshold(counts, thresholds)) {
      return []
    }
    const open = StatusFindings.plural(counts.openRootIncidents, "open root incident")
    const atLeast = counts.atLeast ? "at least " : ""
    return [
      {
        severity: "critical",
        code: "INCIDENTS_CRITICAL",
        message: `${atLeast}${open}${StatusFindings.largestOf(counts)}: critical at ${input.criticalRule(thresholds)}`,
      },
    ]
  }

  private static largestOf({ largestCause, largestCluster }: ClusterIncidentCounts): string {
    return largestCause === undefined
      ? ""
      : `, ${largestCluster} of them ${largestCause.type} at ${largestCause.elementId}`
  }

  private static ofGroup(group: ClusterIncidentGroup): ClusterFinding {
    const count = StatusFindings.plural(group.count, `${group.type} incident`)
    return {
      severity: "warning",
      code: "INCIDENTS",
      message: `${count} at ${StatusFindings.where(group)}: ${IncidentGroups.causeOf(group)}`,
    }
  }

  private static where(group: ClusterIncidentGroup): string {
    const tenant = group.tenantId === undefined ? "" : ` in tenant ${group.tenantId}`
    return `${group.processDefinitionKey}/${group.activityId}${tenant}`
  }

  private static ofKey(key: string): ClusterFinding {
    return {
      severity: "warning",
      code: "UNKNOWN_KEY",
      message: `process definition key ${key} is not deployed`,
    }
  }

  private static plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`
  }

  private static compare(left: ClusterFinding, right: ClusterFinding): number {
    return (
      SEVERITY_ORDER.indexOf(left.severity) - SEVERITY_ORDER.indexOf(right.severity) ||
      TextOrder.compare(left.code, right.code) ||
      TextOrder.compare(left.message, right.message)
    )
  }
}
