/**
 * A Camunda 8 cluster's status as c8-core judges it (#841, slice J1), in the server's words: the
 * one judgement `engine_status`, the web app's verdict feed and the chat's overview, incidents and
 * process count by (`ClusterJudgements`), the status it builds (`ClusterStatus`) and the walk of
 * the cluster's newest incidents (`IncidentScans`), so the server and the CLI write a cluster's
 * status once. The server binds three options: the threshold sentence of c7-core's status
 * (`criticalIncidentsRule`), so a cluster's critical finding reads as Camunda 7's, the incident
 * groups that get a finding, as many as the model's status lists (`MAX_STATUS_ROWS`), and the cut
 * of a group's message, the server's one cut of an engine's message (`truncateMessage`), so a
 * group words an incident as the cockpit's cards and causes do. Of the engine module's shipped
 * code only src/lib/engine imports c8-core, so the data builders judge through here; their
 * floors, the call's runtime, the row cut and `statusRule` stay theirs. A process's jobs without
 * retries are counted by c8-core's rule too (`FailedJobs`, #841 J5), over the count the server
 * keeps on its floor (data/contract/job-counts.ts), so the status, the overview and the process
 * count them alike.
 */

import { criticalIncidentsRule } from "@miragon/pulse-c7-core"
import {
  C8Failures,
  C8Runtime,
  type ClusterIncidentScan,
  type ClusterJudgement,
  type ClusterJudgementInput,
  type ClusterJudgementOptions,
  ClusterJudgements,
  type ClusterProcesses,
  ClusterStatus,
  type ClusterStatusAsk,
  type ClusterStatusReads,
  type ClusterStatusView,
  type CountedProcess,
  FailedJobs,
  type IncidentScanOptions,
  IncidentScans,
  type ProcessRef,
  type ScannedIncident,
  StatusReads,
} from "@miragon/pulse-c8-core"
import type {
  DefinitionSummary,
  IncidentFilter,
  JobCount,
  JobFilter,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { MAX_STATUS_ROWS } from "../core-adapter/composites.js"
import { truncateMessage } from "../mcp/failure-text.js"
import { clusterPartOf } from "./runtime-parts.js"

export type {
  ClusterIncidentScan,
  ClusterJudgement,
  ClusterProcesses,
  CountedProcess,
  ScannedIncident,
}

/**
 * The server's options of every judgement: c7-core's threshold sentence, its listed groups and its
 * cut of a message.
 */
const SERVER_JUDGEMENT: ClusterJudgementOptions = {
  criticalRule: criticalIncidentsRule,
  maxGroups: MAX_STATUS_ROWS,
  cutMessage: (message) => truncateMessage(message) ?? "",
}

/** The state of a cluster, judged once for the status, the verdict and the cockpit alike. */
export function judgeCluster(input: ClusterJudgementInput): ClusterJudgement {
  return ClusterJudgements.judge(input, SERVER_JUDGEMENT)
}

/**
 * `definitions`, each counting at least the incidents of `incidents` scanned of it: the overview's
 * health and the incidents' cards count a process so, never below the causes beside them.
 */
export function countingScanned(
  definitions: readonly DefinitionSummary[],
  incidents: readonly ScannedIncident[],
): DefinitionSummary[] {
  return ClusterJudgements.countingScanned(definitions, incidents)
}

/** The incidents of `incidents` of a process `definitions` does not list (its list lags). */
export function unlistedIncidents<Scanned extends ScannedIncident>(
  definitions: readonly DefinitionSummary[],
  incidents: readonly Scanned[],
): Scanned[] {
  return ClusterJudgements.unlistedIncidents(definitions, incidents)
}

/** How many incidents a cluster's scan reads at most (`walkClusterIncidents` without options). */
export const CLUSTER_SCAN_LIMIT: number = IncidentScans.LIMIT

/**
 * The newest open incidents `runtime` lists by `filter`, newest first: 1,000 at most in pages of
 * 100, or to the `limit` and in the `page` size `options` names, the cut named (`truncated`). A
 * cluster keeps pages of 100, the page c8-core's skip cap is sized to; the walk takes any runtime
 * of the contract.
 */
export function walkClusterIncidents(
  runtime: ProcessRuntime,
  filter: IncidentFilter,
  options?: IncidentScanOptions,
): Promise<ClusterIncidentScan> {
  return IncidentScans.walk(runtime, filter, options)
}

/**
 * Every open incident `scan` holds, newest first, those of a version the cluster no longer answers
 * among them, each under its own process with its version unknown (owner decision 25 of #841):
 * what a judgement groups and counts, and what the cockpit's health, incidents, process and cause
 * count and list beside it, so none of them counts below the judgement.
 */
export function scannedIncidents(scan: ClusterIncidentScan): ScannedIncident[] {
  return IncidentScans.incidentsOf(scan)
}

/**
 * c8-core's read of the processes a status of some keys lists, beyond the contract (owner
 * decision 26 of #841): the named ones alone, else the whole cluster's, those read past its cap of
 * 10,000 rows marked `cut`; none where `runtime` is not c8-core's, whose contract has no such read.
 * Each read goes through a part of its own of `runtime`, taken as it is sent (`clusterPartOf`).
 */
export function clusterProcessesOf(
  runtime: ProcessRuntime,
): ((keys: readonly string[]) => Promise<ClusterProcesses>) | undefined {
  if (!(runtime instanceof C8Runtime)) return undefined
  return (keys) => clusterPartOf(runtime).readProcesses(keys)
}

/** Whether `error` is a cluster's read that stopped at its cap of 10,000 rows, as c8-core says. */
export function pastTheCap(error: unknown): boolean {
  return C8Failures.pastTheCap(error)
}

/** A status's reads as the server hands them: its processes by the keys named, on its floors. */
type FlooredStatusReads = Omit<ClusterStatusReads, "definitions"> &
  Required<Pick<ClusterStatusReads, "processes">>

/** The status of a cluster over `reads`, its lists whole, for the processes `asked` names. */
export function readClusterStatus(
  reads: FlooredStatusReads,
  asked: ClusterStatusAsk,
): Promise<ClusterStatusView> {
  return ClusterStatus.read(
    { ...StatusReads.over(reads.runtime), ...reads },
    asked,
    SERVER_JUDGEMENT,
  )
}

/** The open jobs without retries of `process`, a key in its tenant: the filter of its count. */
export function failedJobsFilterOf(process: ProcessRef): JobFilter {
  return FailedJobs.filterOf(process)
}

/**
 * The jobs without retries of each of `processes` by `count`, eight at once: 0 without a read for
 * a process whose row shows neither an instance with incident nor an open incident (the scan's
 * included where it raised the row); a failed count fails them all.
 */
export function countFailedJobsOf<Counted extends JobCount>(
  processes: readonly CountedProcess[],
  count: (filter: JobFilter) => Promise<Counted>,
): Promise<(Counted | JobCount)[]> {
  return FailedJobs.of(processes, count)
}

/** Counts summed: a lower bound where one of them is. */
export function sumJobCounts(counts: readonly JobCount[]): JobCount {
  return FailedJobs.sum(counts)
}
