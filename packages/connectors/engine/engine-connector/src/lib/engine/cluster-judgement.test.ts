/**
 * The server's walk of an engine's newest open incidents, c8-core's (`IncidentScans`, whose pages,
 * cut and options c8-core's test/status/incident-scans.test.ts holds, #841 J1): every caller of
 * today reads a cluster's newest 1,000 in pages of 100 as before, and a caller may name a limit and
 * a page size of its own (#671, S2), the cut named either way, so what it counts stays a lower bound
 * where the walk stopped at its limit.
 */

import { describe, expect, it, vi } from "vitest"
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
} from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import { walkClusterIncidents } from "./cluster-judgement.js"

/** The `n`th newest of an engine's open incidents. */
const incident = (n: number): Incident => ({
  id: IncidentId(String(9_000_000 + n)),
  instanceId: InstanceId(String(8_000_000 + n)),
  definition: {
    id: DefinitionId("2251799813685249"),
    bpmnProcessId: BpmnProcessId("pulse-order"),
    tenantId: null,
    version: 1,
  },
  elementId: ElementId("chargePayment"),
  type: "failedJob",
  message: `Card declined for order ${String(n)}`,
  createdAt: IsoTimestamp(new Date(Date.UTC(2026, 11, 8, 12) - n * 1000).toISOString()),
})

/** An engine's runtime that holds `total` open incidents, paged by offset cursors, each page kept. */
function engineHolding(total: number) {
  const search = vi.fn((_: unknown, { limit, after }: PageRequest) => {
    const from = after === undefined ? 0 : Number(after)
    const to = Math.min(total, from + limit)
    const items = Array.from({ length: to - from }, (_, index) => incident(from + index))
    return Promise.resolve(to < total ? { items, next: PageCursor(String(to)) } : { items })
  })
  const runtime = new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), {
    searchIncidents: search,
  })
  return { runtime, pages: () => search.mock.calls.map(([, page]) => page) }
}

describe("walkClusterIncidents", () => {
  it("walks the newest 1,000 in pages of 100 where its caller names no options, as every caller of today", async () => {
    const { runtime, pages } = engineHolding(2500)

    const scan = await walkClusterIncidents(runtime, {})

    expect(scan.items).toHaveLength(1000)
    expect(scan.truncated).toBe(true)
    expect(pages()).toHaveLength(10)
    expect(pages()[0]).toStrictEqual({ limit: 100 })
  })

  it("walks to the limit and in the page size its caller names, the cut named", async () => {
    const { runtime, pages } = engineHolding(2500)

    const scan = await walkClusterIncidents(runtime, {}, { limit: 2000, page: 500 })

    expect(scan.items.map(({ id }) => id)).toEqual(
      Array.from({ length: 2000 }, (_, n) => incident(n).id),
    )
    expect(scan.truncated).toBe(true)
    expect(pages()).toStrictEqual([
      { limit: 500 },
      { limit: 500, after: "500" },
      { limit: 500, after: "1000" },
      { limit: 500, after: "1500" },
    ])
  })

  it("says nothing was cut where the engine's last incident ends the walk before its limit", async () => {
    const { runtime } = engineHolding(1800)

    const scan = await walkClusterIncidents(runtime, {}, { limit: 2000, page: 500 })

    expect(scan.items).toHaveLength(1800)
    expect(scan.truncated).toBe(false)
  })
})
