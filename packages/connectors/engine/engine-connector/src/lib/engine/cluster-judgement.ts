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
 * floors, the call's runtime, the row cut and `statusRule` stay theirs.
 */

import { criticalIncidentsRule } from "@miragon/pulse-c7-core"
import {
  type ClusterIncidentScan,
  type ClusterJudgement,
  type ClusterJudgementInput,
  type ClusterJudgementOptions,
  ClusterJudgements,
  ClusterStatus,
  type ClusterStatusAsk,
  type ClusterStatusReads,
  type ClusterStatusView,
  IncidentScans,
} from "@miragon/pulse-c8-core"
import type {
  DefinitionSummary,
  Incident,
  IncidentFilter,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { MAX_STATUS_ROWS } from "../core-adapter/composites.js"
import { truncateMessage } from "../mcp/failure-text.js"

export type { ClusterIncidentScan, ClusterJudgement }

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
  incidents: readonly Incident[],
): DefinitionSummary[] {
  return ClusterJudgements.countingScanned(definitions, incidents)
}

/** The incidents of `incidents` of a process `definitions` does not list (its list lags). */
export function unlistedIncidents(
  definitions: readonly DefinitionSummary[],
  incidents: readonly Incident[],
): Incident[] {
  return ClusterJudgements.unlistedIncidents(definitions, incidents)
}

/** The newest open incidents `runtime` lists by `filter`, 1,000 at most, the cut named. */
export function walkClusterIncidents(
  runtime: ProcessRuntime,
  filter: IncidentFilter,
): Promise<ClusterIncidentScan> {
  return IncidentScans.walk(runtime, filter)
}

/** The status of a cluster over `reads`, its lists whole, for the processes `asked` names. */
export function readClusterStatus(
  reads: ClusterStatusReads,
  asked: ClusterStatusAsk,
): Promise<ClusterStatusView> {
  return ClusterStatus.read(reads, asked, SERVER_JUDGEMENT)
}
