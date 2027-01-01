/**
 * What the commands that serve a Camunda 8 cluster need from it, in the CLI's own terms: the
 * engine contract stays behind it in the cluster's adapter (src/engines/camunda8), and every
 * failure arrives as the CLI's error with its code. Types only.
 */

import type * as core from "@miragon/pulse-c7-core"
import type { HttpRequest } from "../http/types.js"
import type { ClusterInspectAsk, ClusterInspected } from "./cluster-inspection.js"
import type { ClusterWaitAsk, ClusterWatch } from "./cluster-waiting.js"

/**
 * What a cluster's status asks: the processes it names (BPMN process ids; none for the whole
 * cluster) and how it judges them, the thresholds and their sentence as Camunda 7's status judges.
 */
export interface ClusterStatusAsk {
  readonly keys: readonly string[]
  readonly thresholds: core.VerdictThresholds
  readonly criticalRule: (thresholds: core.VerdictThresholds) => string
  /** The incident groups that get a finding, the first ones. */
  readonly maxGroups: number
}

/** A finding of a cluster's status: its incidents and the keys it lacks, with no next step. */
interface ClusterFinding {
  readonly severity: "critical" | "warning"
  readonly code: string
  readonly message: string
}

/** A process of a cluster's status: a key in its tenant, its latest version and its counts. */
interface ClusterDefinitionStatus {
  readonly key: string
  readonly tenantId?: string
  readonly name?: string
  readonly latestVersion: number
  readonly versions: null
  readonly instances: number
  /** Its jobs without retries; null where the count failed. */
  readonly failedJobs: number | null
  readonly failedJobsAtLeast?: true
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

/** The open incidents of one process, element and cause, the newest first. */
export interface ClusterIncidentGroup {
  readonly processDefinitionKey: string
  readonly tenantId?: string
  readonly activityId: string
  readonly type: string
  readonly message: string
  readonly count: number
  readonly firstAt: string
  readonly lastAt: string
  readonly processInstanceIds: readonly string[]
  readonly rootCause?: string
}

/**
 * A cluster's status as the MCP server's engine_status gives it (c8-core's `ClusterStatus`): the
 * keys of Camunda 7's, `null` for what only Camunda 7 reads, each named in `unread`, a lower bound
 * marked `…AtLeast`, the cuts in `truncated`. `status` is null where the cluster lists no
 * process.
 */
export interface ClusterStatusData {
  readonly engine: { readonly version: string; readonly latencyMs: number }
  readonly status: core.EngineStatus | null
  readonly findings: readonly ClusterFinding[]
  readonly definitions: readonly ClusterDefinitionStatus[]
  /** The processes past the cluster's cap of 10,000 rows were not read: a lower bound. */
  readonly definitionsAtLeast?: true
  readonly incidents: readonly ClusterIncidentGroup[]
  readonly rootIncidentsTotal: number | null
  readonly rootIncidentsAtLeast?: true
  readonly outsideAnyProcess?: { readonly count: number; readonly atLeast: boolean }
  readonly incidentsTotal: null
  readonly propagated: null
  readonly externalTasks: null
  readonly jobs: null
  readonly tasks: { readonly open: number; readonly openAtLeast?: true } | null
  readonly batches: null
  readonly unread: readonly string[]
  readonly truncated?: readonly string[]
}

export interface ClusterPort {
  /**
   * The version the cluster names in its topology, read behind c8-core's version floor (8.9): a
   * cluster below it fails as CONFIG.
   */
  version(): Promise<string>
  /** The request `version` sends, as `--dry-run` shows it. */
  readonly versionRequest: HttpRequest
  /** The cluster's status, its lists whole; every read of it shares the run's counts. */
  status(ask: ClusterStatusAsk): Promise<ClusterStatusData>
  /**
   * The requests the status `ask` sends before an answer shapes one, sending nothing: the topology
   * first, then the first reads of its processes and incidents.
   */
  statusRequests(ask: ClusterStatusAsk): Promise<readonly HttpRequest[]>
  /** Whether a cluster could have given `id` to an instance: a number, no id of a Camunda 7 engine. */
  isInstanceKey(id: string): boolean
  /** The instance `ask` names or selects, its lists whole, or why there is none to show. */
  inspect(ask: ClusterInspectAsk): Promise<ClusterInspected>
  /**
   * The requests `inspect` sends before an answer shapes one, sending nothing: the topology, then
   * the instance or the searches that select it.
   */
  inspectRequests(ask: ClusterInspectAsk): Promise<readonly HttpRequest[]>
  /** How long what the cluster shows may lag behind its engine, in ms. */
  readonly exportLagMs: number
  /** Follows the instance `ask` names or selects; `now` is the clock of the wait, in ms. */
  watch(ask: ClusterWaitAsk, now: () => number): ClusterWatch
  /** The requests the first look sends before an answer shapes one, sending nothing. */
  watchRequests(ask: ClusterWaitAsk): Promise<readonly HttpRequest[]>
}
