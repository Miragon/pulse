/**
 * `engine_status` on a Camunda 8 cluster (owner decisions Q1 and Q2 of #767, slice B6): the keys of
 * Camunda 7's status (`engineStatusForModel`, c7-core's `StatusData`), each from a read of the
 * engine contract, so the model reads one key set on either dialect while c7-core and the CLI stay
 * as they are. Its reads: what the cluster says it is, timed; its list of processes, the engine
 * screen's on its floor (`readEngineProcesses`: each process's latest version, running instances
 * and open incidents over every version, `incidentsAtLeast` where a search stopped counting); and
 * the newest open incidents, the scan the web app's verdict shares (`scanClusterIncidents`), of the
 * whole cluster or, with `processDefinitionKeyIn` (BPMN process ids on a cluster), of each named
 * process. From them the one judgement the verdict feed answers too (cluster-judgement.ts), so a
 * process counts at least the incidents scanned of it whichever read is the newer:
 *
 * - `definitions`: the processes with instances or incidents, the named ones whatever they hold,
 *   most incidents first, `incidentsAtLeast` where the count is a lower bound;
 * - `rootIncidentsTotal`: their open root incidents summed (a cluster copies none),
 *   `rootIncidentsAtLeast` where it is a lower bound; `null` and named in `unread` where the
 *   cluster lists no process to the server, as `status` is, with no finding;
 * - `outsideAnyProcess`, without named keys, as Camunda 7's: none, since a cluster raises every
 *   incident in a process instance (its search names the instance of each);
 * - `incidents`: the scanned incidents in groups by process and cause (cluster-incident-groups.ts);
 * - the findings INCIDENTS_CRITICAL, INCIDENTS (a group each) and UNKNOWN_KEY in c7-core's words
 *   (cluster-findings.ts), and the contract's verdict over them;
 * - `null` for what only Camunda 7 reads (`jobs`, `externalTasks`, `tasks`, `batches`, every open
 *   incident with the copies, a definition's versions and failed jobs), each named in `unread`,
 *   the screens' word for a read not made.
 *
 * Every list is cut as Camunda 7's is (`MAX_STATUS_ROWS`), each cut named in `truncated`.
 */

import type {
  DefinitionSummary,
  ProcessRuntime,
  VerdictThresholds,
} from "@miragon/pulse-engine-core"
import {
  clusterStatusRule,
  type EngineStatusArgs,
  MAX_STATUS_ROWS,
} from "../lib/core-adapter/composites.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { compareTenants, compareText } from "./cluster-incident-groups.js"
import { type ClusterIncidentScan, scanClusterIncidents } from "./cluster-incident-scan.js"
import { type ClusterJudgement, judgeCluster } from "./cluster-judgement.js"
import { readEngineProcesses } from "./screens/engine-screen-data.js"

/** None: a cluster raises every incident in a process instance, so none lies outside a process. */
const OUTSIDE_ANY_PROCESS = { count: 0, atLeast: false } as const

/** What a cluster has no read for: each a `null` of the status, named. */
const UNREAD = [
  "incidentsTotal",
  "propagated",
  "externalTasks",
  "jobs",
  "tasks",
  "batches",
  "definitions.versions",
  "definitions.failedJobs",
] as const

/** A process's status: a key in one tenant, named only where it has one. */
interface ClusterDefinitionStatus {
  readonly key: string
  readonly tenantId?: string
  readonly name?: string
  readonly latestVersion: number
  readonly versions: null
  readonly instances: number
  readonly failedJobs: null
  readonly incidents: number
  readonly incidentsAtLeast?: true
}

/** The process's row: its latest version's names, its counts, what a cluster cannot read null. */
function definitionRow({
  latest,
  running,
  incidents,
  incidentsAtLeast,
}: DefinitionSummary): ClusterDefinitionStatus {
  return {
    key: latest.bpmnProcessId,
    ...(latest.tenantId === null ? {} : { tenantId: latest.tenantId }),
    ...(latest.name === undefined ? {} : { name: latest.name }),
    latestVersion: latest.version,
    versions: null,
    instances: running,
    failedJobs: null,
    incidents,
    ...(incidentsAtLeast === true ? { incidentsAtLeast } : {}),
  }
}

/** The rows of `inScope`: with instances or incidents, or named; most incidents first. */
function definitionRows(inScope: readonly DefinitionSummary[], keys: readonly string[]) {
  return inScope
    .map(definitionRow)
    .filter((row) => keys.includes(row.key) || row.instances + row.incidents > 0)
    .sort(
      (left, right) =>
        right.incidents - left.incidents ||
        right.instances - left.instances ||
        compareText(left.key, right.key) ||
        compareTenants(left.tenantId, right.tenantId),
    )
}

/** The first `MAX_STATUS_ROWS` rows; a cut is named in `notes`. */
function firstRows<T>(rows: readonly T[], label: string, notes: string[]): readonly T[] {
  if (rows.length <= MAX_STATUS_ROWS) return rows
  notes.push(`${label}: ${MAX_STATUS_ROWS} of ${rows.length} shown`)
  return rows.slice(0, MAX_STATUS_ROWS)
}

/** The newest incidents of the whole cluster, or of each named process (`keys`), merged. */
async function scanned(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  keys: readonly string[],
): Promise<ClusterIncidentScan> {
  if (keys.length === 0) return scanClusterIncidents(engine, { runtime })
  const scans = await Promise.all(
    keys.map((key) => scanClusterIncidents(engine, { bpmnProcessId: key, runtime })),
  )
  return {
    items: scans.flatMap(({ items }) => items),
    truncated: scans.some(({ truncated }) => truncated),
  }
}

/**
 * What the cluster says it is, and how long it took to say: the call's first read through its
 * runtime, so its reads beside it wait for the version it reads.
 */
async function timedVersion(runtime: ProcessRuntime) {
  const started = Date.now()
  const { version } = await runtime.describeEngine()
  return { version, latencyMs: Date.now() - started }
}

/** The note of a cut scan: how many of the incidents in scope it loaded. */
function scanNotes(scan: ClusterIncidentScan, { counts }: ClusterJudgement): string[] {
  if (!scan.truncated) return []
  const total = `${counts.atLeast ? "at least " : ""}${counts.openRootIncidents}`
  return [`incidents: ${scan.items.length} of ${total} loaded`]
}

/**
 * The open root incidents in scope, a lower bound where `rootIncidentsAtLeast`; unknown and named
 * in `unread` where there is no verdict, since the cluster then listed the server no process.
 */
function rootIncidentsOf({ status, counts }: ClusterJudgement) {
  if (status === null) {
    return { rootIncidentsTotal: null, unread: ["rootIncidentsTotal", ...UNREAD] }
  }
  return {
    rootIncidentsTotal: counts.openRootIncidents,
    ...(counts.atLeast ? { rootIncidentsAtLeast: true } : {}),
    unread: UNREAD,
  }
}

/** The named keys of `args`, without keys of spaces, each once. */
function keysOf(args: EngineStatusArgs): string[] {
  return [...new Set((args.processDefinitionKeyIn ?? []).filter((key) => key.trim() !== ""))]
}

/** The status of the cluster `engine`, by the verdict's thresholds. */
export async function clusterStatusForModel(
  engine: ResolvedContractEngine,
  args: EngineStatusArgs,
  thresholds: VerdictThresholds,
) {
  const keys = keysOf(args)
  const runtime = runtimeOf(engine)
  const [version, { definitions }, scan] = await Promise.all([
    timedVersion(runtime),
    readEngineProcesses(engine, { runtime }),
    scanned(engine, runtime, keys),
  ])
  const judged = judgeCluster({ definitions, keys, incidents: scan.items, thresholds })
  const notes = scanNotes(scan, judged)
  const groups = firstRows(judged.groups, "incident groups", notes)
  const { unread, ...rootIncidents } = rootIncidentsOf(judged)
  return {
    engine: { id: engine.engineId, ...version },
    status: judged.status,
    findings: judged.findings,
    definitions: firstRows(definitionRows(judged.inScope, keys), "definitions", notes),
    incidents: groups,
    ...rootIncidents,
    ...(keys.length > 0 ? {} : { outsideAnyProcess: OUTSIDE_ANY_PROCESS }),
    incidentsTotal: null,
    propagated: null,
    externalTasks: null,
    jobs: null,
    tasks: null,
    batches: null,
    unread,
    ...(notes.length > 0 ? { truncated: notes } : {}),
    statusRule: clusterStatusRule(thresholds),
  }
}
