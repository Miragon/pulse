import {
  type DefinitionSummary,
  type EngineVerdict,
  type IncidentCount,
  Verdicts,
  type VerdictThresholds,
} from "@miragon/pulse-engine-core"
import type { ScannedIncident } from "../model/scanned-incidents.js"
import { type ClusterIncidentCounts, IncidentCounts } from "./incident-counts.js"
import { type ClusterIncidentGroup, IncidentGroups } from "./incident-groups.js"
import { type ClusterFinding, StatusFindings } from "./status-findings.js"

export interface ClusterJudgementInput {
  readonly definitions: readonly DefinitionSummary[]
  readonly keys: readonly string[]
  readonly incidents: readonly ScannedIncident[]
  readonly thresholds: VerdictThresholds
  readonly listed?: boolean
  readonly openIncidents?: IncidentCount | undefined
}

export interface ClusterJudgementOptions {
  readonly criticalRule: (thresholds: VerdictThresholds) => string
  readonly maxGroups: number
  readonly cutMessage: (message: string) => string
}

export interface ClusterJudgement {
  readonly status: EngineVerdict | null
  readonly inScope: readonly DefinitionSummary[]
  readonly counts: ClusterIncidentCounts
  readonly groups: readonly ClusterIncidentGroup[]
  readonly findings: readonly ClusterFinding[]
}

interface ProcessRef {
  readonly bpmnProcessId: string
  readonly tenantId: string | null
}

export class ClusterJudgements {
  static judge(input: ClusterJudgementInput, options: ClusterJudgementOptions): ClusterJudgement {
    const { definitions, keys, incidents, thresholds } = input
    const inScope = ClusterJudgements.countingScanned(
      ClusterJudgements.scopeOf(definitions, keys),
      incidents,
    )
    const unlisted = ClusterJudgements.unlistedIncidents(definitions, incidents)
    const counts = IncidentCounts.of(inScope, incidents, unlisted.length, input.openIncidents)
    const groups = IncidentGroups.of(incidents, options.cutMessage)
    if (!(input.listed ?? definitions.length > 0)) {
      return { status: null, inScope, counts, groups, findings: [] }
    }
    const findings = StatusFindings.of({
      counts,
      groups: groups.slice(0, options.maxGroups),
      unknownKeys: ClusterJudgements.unknownKeysOf(input),
      thresholds,
      criticalRule: options.criticalRule,
    })
    const status = Verdicts.of({ ...counts, findings }, thresholds)
    return { status, inScope, counts, groups, findings }
  }

  static countingScanned(
    definitions: readonly DefinitionSummary[],
    incidents: readonly ScannedIncident[],
  ): DefinitionSummary[] {
    const scanned = ClusterJudgements.scannedPerProcess(incidents)
    return definitions.map((process) =>
      ClusterJudgements.atLeastScanned(
        process,
        scanned.get(ClusterJudgements.processOf(process.latest)) ?? 0,
      ),
    )
  }

  static unlistedIncidents<Scanned extends ScannedIncident>(
    definitions: readonly DefinitionSummary[],
    incidents: readonly Scanned[],
  ): Scanned[] {
    const listed = new Set(definitions.map(({ latest }) => ClusterJudgements.processOf(latest)))
    return incidents.filter(
      ({ definition }) => !listed.has(ClusterJudgements.processOf(definition)),
    )
  }

  private static processOf(ref: ProcessRef): string {
    return JSON.stringify([ref.bpmnProcessId, ref.tenantId])
  }

  private static scannedPerProcess(incidents: readonly ScannedIncident[]): Map<string, number> {
    const scanned = new Map<string, number>()
    for (const { definition } of incidents) {
      const process = ClusterJudgements.processOf(definition)
      scanned.set(process, (scanned.get(process) ?? 0) + 1)
    }
    return scanned
  }

  private static atLeastScanned(process: DefinitionSummary, scanned: number): DefinitionSummary {
    return scanned > process.incidents
      ? { ...process, incidents: scanned, incidentsAtLeast: true }
      : process
  }

  private static scopeOf(
    definitions: readonly DefinitionSummary[],
    keys: readonly string[],
  ): readonly DefinitionSummary[] {
    const named = new Set(keys)
    return keys.length === 0
      ? definitions
      : definitions.filter(({ latest }) => named.has(latest.bpmnProcessId))
  }

  private static unknownKeysOf({ definitions, incidents, keys }: ClusterJudgementInput): string[] {
    const known = new Set<string>([
      ...definitions.map(({ latest }) => latest.bpmnProcessId),
      ...incidents.map(({ definition }) => definition.bpmnProcessId),
    ])
    return keys.filter((key) => !known.has(key))
  }
}
