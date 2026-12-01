/**
 * The live verdict of a Camunda 8 cluster (owner decision Q1 of #767, slice B6): the contract's one
 * verdict (`Verdicts` of @miragon/pulse-engine-core, Camunda 7's by the same rule) over the
 * cluster's open root incidents, by the deployment's thresholds (`ENGINE_HEALTH_*`), for
 * `engine_status` and the web app's verdict feed alike, over the one judgement of both
 * (cluster-judgement.ts). A cluster holds no copy of an incident, so every open incident counts:
 * the processes' from the list of processes (`incidents` per process, at least that many where a
 * search stopped counting or the scan holds more, `incidentsAtLeast`) and those the scan holds of a
 * process the list lacks, the largest cause over the newest incidents of its scan
 * (cluster-incident-scan.ts), a lower bound where the scan stopped. A lower bound never raises a
 * false critical. The verdict judges the cluster as exported: its searches lag behind the engine,
 * so an incident raised a moment ago may count only on the next read. Where the cluster lists no
 * process to the server there is no verdict (`null`): a client without read rights gets empty
 * lists, not an error (docs/mcp/camunda8.md), and an engine without an incident would read ok.
 */

import {
  type DefinitionSummary,
  type EngineVerdict,
  type Incident,
  type IncidentCause,
  type VerdictInput,
  Verdicts,
  type VerdictThresholds,
} from "@miragon/pulse-engine-core"

/** The verdict's incident inputs of a cluster, and the largest cause they name. */
export interface ClusterIncidentCounts {
  /** The processes' open root incidents summed, a lower bound where `atLeast`. */
  readonly openRootIncidents: number
  /** Whether a process's count is a lower bound, or the scan holds a process the list lacks. */
  readonly atLeast: boolean
  /** The incidents of the largest cause among those scanned, a lower bound over a cut scan. */
  readonly largestCluster: number
  /** That cause; absent without an incident scanned. */
  readonly largestCause?: IncidentCause
}

/**
 * The counts the verdict judges, over `definitions` (the processes in scope), `incidents` (the
 * scan's) and the `unlisted` of them, of processes the list lacks.
 */
export function clusterIncidentCounts(
  definitions: readonly DefinitionSummary[],
  incidents: readonly Incident[],
  unlisted: number,
): ClusterIncidentCounts {
  const largest = Verdicts.largestCause(incidents)
  return {
    openRootIncidents: definitions.reduce((sum, process) => sum + process.incidents, unlisted),
    atLeast: unlisted > 0 || definitions.some((process) => process.incidentsAtLeast === true),
    largestCluster: largest?.count ?? 0,
    ...(largest === undefined ? {} : { largestCause: largest.cause }),
  }
}

/**
 * The verdict of a cluster that `listsProcesses` (any process at all, whatever the scope), over
 * `input`; none where it lists no process to the server.
 */
export function clusterVerdict(
  listsProcesses: boolean,
  input: VerdictInput,
  thresholds: VerdictThresholds,
): EngineVerdict | null {
  return listsProcesses ? Verdicts.of(input, thresholds) : null
}
