import type {
  DefinitionSummary,
  EngineVerdict,
  ProcessRuntime,
  VerdictThresholds,
} from "@miragon/pulse-engine-core"
import {
  type ClusterJudgement,
  type ClusterJudgementOptions,
  ClusterJudgements,
} from "./cluster-judgements.js"
import { type ClusterDefinitionStatus, DefinitionRows } from "./definition-rows.js"
import type { ClusterIncidentGroup } from "./incident-groups.js"
import { type ClusterIncidentScan, IncidentScans } from "./incident-scans.js"
import type { ClusterFinding } from "./status-findings.js"

export interface ClusterStatusReads {
  readonly runtime: ProcessRuntime
  readonly definitions: () => Promise<readonly DefinitionSummary[]>
  readonly scan: (bpmnProcessId?: string) => Promise<ClusterIncidentScan>
}

export interface ClusterStatusAsk {
  readonly keys: readonly string[]
  readonly thresholds: VerdictThresholds
}

interface TimedVersion {
  readonly version: string
  readonly latencyMs: number
}

export interface ClusterStatusView {
  readonly engine: TimedVersion
  readonly status: EngineVerdict | null
  readonly findings: readonly ClusterFinding[]
  readonly definitions: readonly ClusterDefinitionStatus[]
  readonly incidents: readonly ClusterIncidentGroup[]
  readonly rootIncidentsTotal: number | null
  readonly rootIncidentsAtLeast?: true
  readonly outsideAnyProcess?: { readonly count: 0; readonly atLeast: false }
  readonly incidentsTotal: null
  readonly propagated: null
  readonly externalTasks: null
  readonly jobs: null
  readonly tasks: null
  readonly batches: null
  readonly unread: readonly string[]
  readonly truncated?: readonly string[]
}

interface StatusAnswers {
  readonly engine: TimedVersion
  readonly keys: readonly string[]
  readonly scan: ClusterIncidentScan
  readonly judged: ClusterJudgement
}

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

const OUTSIDE_ANY_PROCESS = { count: 0, atLeast: false } as const

export class ClusterStatus {
  static async read(
    reads: ClusterStatusReads,
    asked: ClusterStatusAsk,
    options: ClusterJudgementOptions,
  ): Promise<ClusterStatusView> {
    const keys = ClusterStatus.keysOf(asked.keys)
    const [engine, definitions, scan] = await Promise.all([
      ClusterStatus.timedVersion(reads.runtime),
      reads.definitions(),
      ClusterStatus.scanned(reads, keys),
    ])
    const judged = ClusterJudgements.judge(
      { definitions, keys, incidents: scan.items, thresholds: asked.thresholds },
      options,
    )
    return ClusterStatus.viewOf({ engine, keys, scan, judged })
  }

  private static keysOf(keys: readonly string[]): string[] {
    return [...new Set(keys.filter((key) => key.trim() !== ""))]
  }

  private static async timedVersion(runtime: ProcessRuntime): Promise<TimedVersion> {
    const started = Date.now()
    const { version } = await runtime.describeEngine()
    return { version, latencyMs: Date.now() - started }
  }

  private static async scanned(
    reads: ClusterStatusReads,
    keys: readonly string[],
  ): Promise<ClusterIncidentScan> {
    if (keys.length === 0) {
      return reads.scan()
    }
    return IncidentScans.merged(await Promise.all(keys.map((key) => reads.scan(key))))
  }

  private static viewOf({ engine, keys, scan, judged }: StatusAnswers): ClusterStatusView {
    const notes = ClusterStatus.scanNotes(scan, judged)
    return {
      engine,
      status: judged.status,
      findings: judged.findings,
      definitions: DefinitionRows.of(judged.inScope, keys),
      incidents: judged.groups,
      ...ClusterStatus.rootIncidentsOf(judged),
      ...(keys.length > 0 ? {} : { outsideAnyProcess: OUTSIDE_ANY_PROCESS }),
      incidentsTotal: null,
      propagated: null,
      externalTasks: null,
      jobs: null,
      tasks: null,
      batches: null,
      unread: judged.status === null ? ["rootIncidentsTotal", ...UNREAD] : UNREAD,
      ...(notes.length > 0 ? { truncated: notes } : {}),
    }
  }

  private static rootIncidentsOf({
    status,
    counts,
  }: ClusterJudgement): Pick<ClusterStatusView, "rootIncidentsTotal" | "rootIncidentsAtLeast"> {
    if (status === null) {
      return { rootIncidentsTotal: null }
    }
    return {
      rootIncidentsTotal: counts.openRootIncidents,
      ...(counts.atLeast ? { rootIncidentsAtLeast: true } : {}),
    }
  }

  private static scanNotes(scan: ClusterIncidentScan, { counts }: ClusterJudgement): string[] {
    if (!scan.truncated) {
      return []
    }
    const total = `${counts.atLeast ? "at least " : ""}${counts.openRootIncidents}`
    return [`incidents: ${scan.items.length} of ${total} loaded`]
  }
}
