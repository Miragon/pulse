import type {
  DefinitionSummary,
  EngineVerdict,
  JobCount,
  ProcessRuntime,
  VerdictThresholds,
} from "@miragon/pulse-engine-core"
import type { ClusterProcesses } from "../model/cluster-processes.js"
import type { ScannedIncident } from "../model/scanned-incidents.js"
import { MOST_ROWS } from "../rest/index.js"
import {
  type ClusterJudgement,
  type ClusterJudgementOptions,
  ClusterJudgements,
} from "./cluster-judgements.js"
import { type ClusterDefinitionStatus, DefinitionRows } from "./definition-rows.js"
import { type CountJobs, FailedJobs } from "./failed-jobs.js"
import type { ClusterIncidentGroup } from "./incident-groups.js"
import { type ClusterIncidentScan, IncidentScans } from "./incident-scans.js"
import type { ClusterFinding } from "./status-findings.js"
import {
  type ClusterTasks,
  type CountProcessTasks,
  type CountTasks,
  StatusTasks,
  type StatusTasksRead,
} from "./status-tasks.js"

export interface ClusterStatusReads {
  readonly runtime: ProcessRuntime
  readonly definitions: () => Promise<readonly DefinitionSummary[]>
  readonly processes?: (keys: readonly string[]) => Promise<ClusterProcesses>
  readonly scan: (bpmnProcessId?: string) => Promise<ClusterIncidentScan>
  readonly countJobs: CountJobs
  readonly countTasks: CountTasks
  readonly countProcessTasks?: CountProcessTasks
}

export interface ClusterStatusAsk {
  readonly keys: readonly string[]
  readonly thresholds: VerdictThresholds
  readonly shownRows?: number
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
  readonly definitionsAtLeast?: true
  readonly incidents: readonly ClusterIncidentGroup[]
  readonly rootIncidentsTotal: number | null
  readonly rootIncidentsAtLeast?: true
  readonly outsideAnyProcess?: { readonly count: 0; readonly atLeast: false }
  readonly incidentsTotal: null
  readonly propagated: null
  readonly externalTasks: null
  readonly jobs: null
  readonly tasks: ClusterTasks | null
  readonly batches: null
  readonly unread: readonly string[]
  readonly truncated?: readonly string[]
}

interface StatusAnswers {
  readonly engine: TimedVersion
  readonly keys: readonly string[]
  readonly cut: boolean
  readonly scan: ClusterIncidentScan
  readonly judged: ClusterJudgement
  readonly listed: readonly DefinitionSummary[]
  readonly failedJobs: readonly JobCount[] | null
  readonly tasks: StatusTasksRead
}

const UNREAD = [
  "incidentsTotal",
  "propagated",
  "externalTasks",
  "jobs",
  "batches",
  "definitions.versions",
] as const

const OUTSIDE_ANY_PROCESS = { count: 0, atLeast: false } as const

const NO_STATUS: StatusTasksRead = { tasks: null, unread: true }

const CUT_NOTE = `definitions: those of the first ${MOST_ROWS.toLocaleString("en-US")} processes, more not read`

export class ClusterStatus {
  static async read(
    reads: ClusterStatusReads,
    asked: ClusterStatusAsk,
    options: ClusterJudgementOptions,
  ): Promise<ClusterStatusView> {
    const keys = ClusterStatus.keysOf(asked.keys)
    const [engine, processes, scan] = await Promise.all([
      ClusterStatus.timedVersion(reads.runtime),
      ClusterStatus.processesOf(reads, keys),
      ClusterStatus.scanned(reads, keys),
    ])
    const incidents = IncidentScans.incidentsOf(scan)
    const judged = ClusterJudgements.judge(
      {
        definitions: processes.definitions,
        keys,
        incidents,
        thresholds: asked.thresholds,
        listed: processes.listed,
        openIncidents: processes.openIncidents,
      },
      options,
    )
    const listed = DefinitionRows.listed(judged.inScope, keys)
    const [failedJobs, tasks] = await Promise.all([
      FailedJobs.of(listed.slice(0, asked.shownRows), reads.countJobs).catch(() => null),
      ClusterStatus.tasksOf(reads, keys, judged, incidents),
    ])
    const { cut } = processes
    return ClusterStatus.viewOf({ engine, keys, cut, scan, judged, listed, failedJobs, tasks })
  }

  private static processesOf(
    reads: ClusterStatusReads,
    keys: readonly string[],
  ): Promise<ClusterProcesses> {
    if (reads.processes !== undefined) {
      return reads.processes(keys)
    }
    return reads
      .definitions()
      .then((definitions) => ({ definitions, cut: false, listed: definitions.length > 0 }))
  }

  private static tasksOf(
    reads: ClusterStatusReads,
    keys: readonly string[],
    judged: ClusterJudgement,
    incidents: readonly ScannedIncident[],
  ): Promise<StatusTasksRead> {
    if (judged.status === null) {
      return Promise.resolve(NO_STATUS)
    }
    return StatusTasks.read({
      keys,
      rows: judged.inScope,
      incidents,
      count: reads.countTasks,
      countProcess: reads.countProcessTasks,
    })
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

  private static viewOf(answers: StatusAnswers): ClusterStatusView {
    const { engine, keys, cut, scan, judged } = answers
    const notes = [...(cut ? [CUT_NOTE] : []), ...ClusterStatus.scanNotes(scan, judged)]
    return {
      engine,
      status: judged.status,
      findings: judged.findings,
      definitions: DefinitionRows.of(answers.listed, answers.failedJobs),
      ...(cut ? { definitionsAtLeast: true } : {}),
      incidents: judged.groups,
      ...ClusterStatus.rootIncidentsOf(judged),
      ...(keys.length > 0 ? {} : { outsideAnyProcess: OUTSIDE_ANY_PROCESS }),
      incidentsTotal: null,
      propagated: null,
      externalTasks: null,
      jobs: null,
      tasks: answers.tasks.tasks,
      batches: null,
      unread: ClusterStatus.unreadOf(judged, answers.tasks),
      ...(notes.length > 0 ? { truncated: notes } : {}),
    }
  }

  private static unreadOf({ status }: ClusterJudgement, { unread }: StatusTasksRead): string[] {
    return [
      ...(status === null ? ["rootIncidentsTotal"] : []),
      ...(unread ? ["tasks"] : []),
      ...UNREAD,
    ]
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
    const loaded = scan.items.length + (scan.gone?.length ?? 0)
    return [`incidents: ${loaded} of ${total} loaded`]
  }
}
