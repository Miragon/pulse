import {
  BpmnProcessId,
  DefinitionId,
  type DefinitionSummary,
  ElementId,
  type Incident,
  IncidentId,
  InstanceId,
  IsoTimestamp,
  type PageRequest,
  PageCursor,
  type ProcessRuntime,
  TenantId,
  type VerdictThresholds,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { vi } from "vitest"
import type { GoneVersionIncident } from "../../src/model/scanned-incidents.js"
import type { ClusterJudgementOptions } from "../../src/status/cluster-judgements.js"

export const THRESHOLDS: VerdictThresholds = { criticalIncidents: 50, criticalClusterSize: 25 }

export const OPTIONS: ClusterJudgementOptions = {
  criticalRule: ({ criticalIncidents, criticalClusterSize }) =>
    `>=${criticalIncidents} open root incidents or >=${criticalClusterSize} of one cause`,
  maxGroups: 10,
  cutMessage: (message) => message.replace(/\s+/g, " ").trim(),
}

export function serverCut(message: string): string {
  const flat = message.replace(/\s+/g, " ").trim()
  return flat.length > 300 ? `${flat.slice(0, 300)}…` : flat
}

export function wholeMessage(message: string): string {
  return message
}

export const SPACED_MESSAGES = [
  "Failed  to   connect",
  "The card gateway failed\n",
  "  \n",
  `Card declined ${"x".repeat(400)}`,
  "java.lang.IllegalStateException: Card declined",
] as const

export interface IncidentShape {
  readonly process?: string
  readonly tenantId?: string | null
  readonly elementId?: string
  readonly type?: string
  readonly message?: string
  readonly instanceId?: string
  readonly secondsAgo?: number
}

export function at(secondsAgo: number): IsoTimestamp {
  return IsoTimestamp(new Date(Date.UTC(2026, 10, 30, 12) - secondsAgo * 1000).toISOString())
}

export function incident(n: number, shape: IncidentShape = {}): Incident {
  const tenantId = shape.tenantId ?? null
  return {
    id: IncidentId(String(9_000_000 + n)),
    instanceId: InstanceId(shape.instanceId ?? String(8_000_000 + n)),
    definition: {
      id: DefinitionId("2251799813685249"),
      bpmnProcessId: BpmnProcessId(shape.process ?? "pulse-order"),
      tenantId: tenantId === null ? null : TenantId(tenantId),
      version: 1,
    },
    elementId: ElementId(shape.elementId ?? "chargePayment"),
    type: shape.type ?? "JOB_NO_RETRIES",
    message: shape.message ?? `Card declined for order ${n}`,
    createdAt: at(shape.secondsAgo ?? n),
  }
}

export function goneIncident(n: number, shape: IncidentShape = {}): GoneVersionIncident {
  const { definition, ...rest } = incident(n, shape)
  return {
    ...rest,
    definition: {
      id: definition.id,
      bpmnProcessId: definition.bpmnProcessId,
      tenantId: definition.tenantId,
    },
  }
}

export interface ProcessShape {
  readonly running?: number
  readonly incidents?: number
  readonly incidentsAtLeast?: true
  readonly tenantId?: string
  readonly name?: string
  readonly version?: number
}

export function processOf(key: string, shape: ProcessShape = {}): DefinitionSummary {
  const incidents = shape.incidents ?? 0
  return {
    latest: {
      id: DefinitionId(`${key}-${shape.tenantId ?? "none"}`),
      bpmnProcessId: BpmnProcessId(key),
      tenantId: shape.tenantId === undefined ? null : TenantId(shape.tenantId),
      version: shape.version ?? 1,
      ...(shape.name === undefined ? {} : { name: shape.name }),
    },
    running: shape.running ?? 0,
    withIncident: incidents,
    incidents,
    ...(shape.incidentsAtLeast === undefined ? {} : { incidentsAtLeast: shape.incidentsAtLeast }),
  }
}

export function searchOf(total: number, pageSize = Infinity) {
  return vi.fn(({ limit, after }: PageRequest) => {
    const from = after === undefined ? 0 : Number(after)
    const to = Math.min(total, from + Math.min(limit, pageSize))
    const items = Array.from({ length: to - from }, (_, index) => incident(from + index))
    return Promise.resolve(to < total ? { items, next: PageCursor(String(to)) } : { items })
  })
}

export function worldRuntime(patch: Partial<ProcessRuntime> = {}): ProcessRuntime {
  return new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), patch)
}
