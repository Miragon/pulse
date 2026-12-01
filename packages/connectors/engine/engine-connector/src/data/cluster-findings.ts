/**
 * The findings of a Camunda 8 cluster's status (cluster-status.ts), in the words of c7-core's
 * findings of the same codes (`FINDING_RULES` of composites.ts): INCIDENTS_CRITICAL where its open
 * root incidents reach the verdict's thresholds (`Verdicts.incidentsAtThreshold`), "at least" where
 * a process's count stopped where the cluster stops counting, with the largest cause among those
 * scanned; INCIDENTS, one per incident group shown; UNKNOWN_KEY, one per named key the cluster lists
 * no process of. Critical first, then by code and message, as c7-core orders them. A cluster reads
 * no job, worker, lock or batch, so it raises none of their findings.
 */

import { Verdicts, type VerdictThresholds } from "@miragon/pulse-engine-core"
import { criticalIncidentsRule } from "@miragon/pulse-c7-core"
import { type ClusterIncidentGroup, compareText } from "./cluster-incident-groups.js"
import type { ClusterIncidentCounts } from "./cluster-verdict.js"

/** One finding: its severity, its code and what it says. */
export interface ClusterFinding {
  readonly severity: "critical" | "warning"
  readonly code: "INCIDENTS_CRITICAL" | "INCIDENTS" | "UNKNOWN_KEY"
  readonly message: string
}

/** What the findings are raised from. */
export interface ClusterFindingInput {
  readonly counts: ClusterIncidentCounts
  readonly groups: readonly ClusterIncidentGroup[]
  readonly unknownKeys: readonly string[]
  readonly thresholds: VerdictThresholds
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/** The critical finding, where the open root incidents reach the thresholds. */
function atThreshold({ counts, thresholds }: ClusterFindingInput): ClusterFinding[] {
  if (!Verdicts.incidentsAtThreshold(counts, thresholds)) return []
  const { largestCause: cause } = counts
  const largest =
    cause === undefined
      ? ""
      : `, ${counts.largestCluster} of them ${cause.type} at ${cause.elementId}`
  const open = `${counts.atLeast ? "at least " : ""}${plural(counts.openRootIncidents, "open root incident")}`
  return [
    {
      severity: "critical",
      code: "INCIDENTS_CRITICAL",
      message: `${open}${largest}: critical at ${criticalIncidentsRule(thresholds)}`,
    },
  ]
}

/** Where a group lies: its element in its process, a key in its tenant. */
function where(group: ClusterIncidentGroup): string {
  const tenant = group.tenantId === undefined ? "" : ` in tenant ${group.tenantId}`
  return `${group.processDefinitionKey}/${group.activityId}${tenant}`
}

/** A finding per group shown. */
const ofGroups = ({ groups }: ClusterFindingInput): ClusterFinding[] =>
  groups.map((group) => ({
    severity: "warning",
    code: "INCIDENTS",
    message: `${plural(group.count, `${group.type} incident`)} at ${where(group)}: ${group.rootCause ?? group.message}`,
  }))

/** A finding per named key the cluster lists no process of. */
const ofKeys = ({ unknownKeys }: ClusterFindingInput): ClusterFinding[] =>
  unknownKeys.map((key) => ({
    severity: "warning",
    code: "UNKNOWN_KEY",
    message: `process definition key ${key} is not deployed`,
  }))

const SEVERITY_ORDER = ["critical", "warning"] as const

/** Every finding of a cluster's status, critical first, then by code and message. */
export function clusterFindings(input: ClusterFindingInput): ClusterFinding[] {
  return [...atThreshold(input), ...ofGroups(input), ...ofKeys(input)].sort(
    (left, right) =>
      SEVERITY_ORDER.indexOf(left.severity) - SEVERITY_ORDER.indexOf(right.severity) ||
      compareText(left.code, right.code) ||
      compareText(left.message, right.message),
  )
}
