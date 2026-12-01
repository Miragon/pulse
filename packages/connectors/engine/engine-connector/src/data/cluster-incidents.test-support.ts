/**
 * A Camunda 8 cluster's open incidents for the tests of its status (#767, slice B6): as many as a
 * test asks for, the newest first, each at pulse-order's charge, behind the contract's incident
 * search with offset cursors, and a cluster whose runtime searches that way, each runtime the
 * server builds counted.
 */

import { vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type Incident,
  IncidentId,
  InstanceId,
  IsoTimestamp,
  type PageRequest,
  PageCursor,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"

/** The `n`th newest of a cluster's open incidents at pulse-order's charge. */
export function clusterIncident(n: number): Incident {
  const at = new Date(Date.UTC(2026, 10, 30, 12) - n * 1000).toISOString()
  return {
    id: IncidentId(String(9_000_000 + n)),
    instanceId: InstanceId(String(8_000_000 + n)),
    definition: {
      id: DefinitionId("2251799813685249"),
      bpmnProcessId: BpmnProcessId("pulse-order"),
      tenantId: null,
      version: 1,
    },
    elementId: ElementId("chargePayment"),
    type: "JOB_NO_RETRIES",
    message: `Card declined for order ${n}`,
    createdAt: IsoTimestamp(at),
  }
}

/** The incident search of a cluster that holds `total` open incidents, paged by offset cursors. */
export function searchOf(total: number) {
  return vi.fn(({ limit, after }: PageRequest) => {
    const from = after === undefined ? 0 : Number(after)
    const to = Math.min(total, from + limit)
    const items = Array.from({ length: to - from }, (_, index) => clusterIncident(from + index))
    return Promise.resolve(to < total ? { items, next: PageCursor(String(to)) } : { items })
  })
}

/** The kit's world as a cluster's runtime, `patch` over it. */
export const worldRuntime = (patch: Partial<ProcessRuntime> = {}) =>
  new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), patch)

/** A cluster as a call resolves it, whose runtime `runtime` builds per read. */
export function clusterOf(runtime: () => ProcessRuntime) {
  const built = vi.fn(runtime)
  const engine = {
    dialect: "c8",
    engineId: "c8",
    backend: { runtime: built },
  } as unknown as ResolvedContractEngine
  return { engine, built }
}
