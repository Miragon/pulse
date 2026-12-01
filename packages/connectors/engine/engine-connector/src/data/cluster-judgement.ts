/**
 * The one judgement of a Camunda 8 cluster's state (#767, slice B6) that `engine_status` and the
 * web app's verdict feed both answer, so the two never judge apart: from the engine screen's list
 * of processes and the newest incidents of the cluster's scan (cluster-incident-scan.ts), each on a
 * floor of 30 s of its own, so either may be the newer read. A process counts at least the
 * incidents the scan holds of it, a lower bound then (`incidentsAtLeast`), and a process the list
 * lacks yet adds the incidents scanned of it, a lower bound too, so the total never falls below the
 * incident groups beside it; the cockpit overview's processes count by it (cluster-overview.ts)
 * and the cockpit's incidents their cards by the same rule (`countingScanned`,
 * `unlistedIncidents`). From them the counts (cluster-verdict.ts), the incident groups
 * (cluster-incident-groups.ts), the findings (cluster-findings.ts) and the contract's verdict over
 * all of them. Where the cluster lists no process to the server there is no verdict,
 * no finding and no total: a client without read rights gets empty lists, not an error, so an empty
 * list says nothing, and no named key is called not deployed.
 */

import type {
  DefinitionSummary,
  EngineVerdict,
  Incident,
  VerdictThresholds,
} from "@miragon/pulse-engine-core"
import { MAX_STATUS_ROWS } from "../lib/core-adapter/composites.js"
import { type ClusterFinding, clusterFindings } from "./cluster-findings.js"
import { type ClusterIncidentGroup, incidentGroups } from "./cluster-incident-groups.js"
import {
  type ClusterIncidentCounts,
  clusterIncidentCounts,
  clusterVerdict,
} from "./cluster-verdict.js"

/** What a cluster's state is judged from. */
export interface ClusterJudgementInput {
  /** Every process the cluster lists to the server, whatever the scope. */
  readonly definitions: readonly DefinitionSummary[]
  /** The BPMN process ids in scope; none for every process. */
  readonly keys: readonly string[]
  /** The newest open incidents of the processes in scope, the scan's. */
  readonly incidents: readonly Incident[]
  readonly thresholds: VerdictThresholds
}

/** A cluster's state as the status and the verdict feed answer it. */
export interface ClusterJudgement {
  /** The contract's verdict; none where the cluster lists no process to the server. */
  readonly status: EngineVerdict | null
  /** The processes in scope, each counting at least the incidents scanned of it. */
  readonly inScope: readonly DefinitionSummary[]
  /** The counts the verdict judges; the status answers no total where there is no verdict. */
  readonly counts: ClusterIncidentCounts
  /** Every incident group, largest first; the findings name the first `MAX_STATUS_ROWS`. */
  readonly groups: readonly ClusterIncidentGroup[]
  /** What the verdict judges from; none where there is no verdict. */
  readonly findings: readonly ClusterFinding[]
}

/** A process: its key in its tenant. */
const processOf = (ref: { readonly bpmnProcessId: string; readonly tenantId: string | null }) =>
  `${ref.bpmnProcessId}\u0000${ref.tenantId ?? ""}`

/** The incidents of `incidents` per process. */
function scannedPerProcess(incidents: readonly Incident[]): Map<string, number> {
  const scanned = new Map<string, number>()
  for (const { definition } of incidents) {
    const process = processOf(definition)
    scanned.set(process, (scanned.get(process) ?? 0) + 1)
  }
  return scanned
}

/** `process`, counting at least the `scanned` incidents: a lower bound where the scan holds more. */
function atLeastScanned(process: DefinitionSummary, scanned: number): DefinitionSummary {
  return scanned > process.incidents
    ? { ...process, incidents: scanned, incidentsAtLeast: true }
    : process
}

/**
 * `definitions`, each counting at least the incidents of `incidents` scanned of it: the overview's
 * health and the incidents' cards count a process so, never below the causes beside them.
 */
export function countingScanned(
  definitions: readonly DefinitionSummary[],
  incidents: readonly Incident[],
): DefinitionSummary[] {
  const scanned = scannedPerProcess(incidents)
  return definitions.map((process) =>
    atLeastScanned(process, scanned.get(processOf(process.latest)) ?? 0),
  )
}

/** The incidents of `incidents` of a process `definitions` does not list (its list lags). */
export function unlistedIncidents(
  definitions: readonly DefinitionSummary[],
  incidents: readonly Incident[],
): Incident[] {
  const listed = new Set(definitions.map(({ latest }) => processOf(latest)))
  return incidents.filter(({ definition }) => !listed.has(processOf(definition)))
}

/** The processes of `definitions` that `keys` name; every one without a key. */
function scopeOf(definitions: readonly DefinitionSummary[], keys: readonly string[]) {
  const named = new Set(keys)
  return keys.length === 0
    ? definitions
    : definitions.filter(({ latest }) => named.has(latest.bpmnProcessId))
}

/** The keys of `keys` the cluster lists no process of and the scan holds no incident of. */
function unknownKeysOf({ definitions, incidents, keys }: ClusterJudgementInput) {
  const known = new Set<string>([
    ...definitions.map(({ latest }) => latest.bpmnProcessId),
    ...incidents.map(({ definition }) => definition.bpmnProcessId),
  ])
  return keys.filter((key) => !known.has(key))
}

/** The state of a cluster, judged once for the status and the verdict feed alike. */
export function judgeCluster(input: ClusterJudgementInput): ClusterJudgement {
  const { definitions, keys, incidents, thresholds } = input
  const inScope = countingScanned(scopeOf(definitions, keys), incidents)
  const unlisted = unlistedIncidents(definitions, incidents)
  const counts = clusterIncidentCounts(inScope, incidents, unlisted.length)
  const groups = incidentGroups(incidents)
  const listsProcesses = definitions.length > 0
  const findings = listsProcesses
    ? clusterFindings({
        counts,
        groups: groups.slice(0, MAX_STATUS_ROWS),
        unknownKeys: unknownKeysOf(input),
        thresholds,
      })
    : []
  const status = clusterVerdict(listsProcesses, { ...counts, findings }, thresholds)
  return { status, inScope, counts, groups, findings }
}
