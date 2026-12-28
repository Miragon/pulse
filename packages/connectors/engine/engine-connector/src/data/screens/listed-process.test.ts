/**
 * The process a list of a process across its versions reads (listed-process.ts, #767 B7), over the
 * kit's fake engine with its tenants' instances: which process a key and a tenant name stands on a
 * floor of 30 s, so a later page of either list that names no tenant (the process of no tenant, as
 * a first page names it by leaving the tenant out) reads its versions again only past the floor or
 * after a write to the engine; a later page that names its tenant reads none, and a refusal is
 * never kept. A list is no older for it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import type { ProcessRuntime, TenantId } from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import { dropAfterWrite } from "../../lib/engine/per-engine.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { buildProcessInstanceListData } from "./instance-list-data.js"
import { listedProcessOf } from "./listed-process.js"
import { SCREEN_FLOOR_MS } from "./screen-floor.js"

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 1) })
})

afterEach(() => {
  vi.useRealTimers()
})

const LABEL = "pulse-label"

/** The fake with its tenants' instances, each tenant whose versions it was asked for recorded. */
function runtimeAsked() {
  const engine = new FakeEngine(FakeWorld.seedWithTenants().state)
  const asked: (TenantId | null)[] = []
  const runtime: ProcessRuntime = new PatchedRuntime(engine, {
    listVersions: (id, tenantId) => {
      asked.push(tenantId)
      return engine.listVersions(id, tenantId)
    },
  })
  return { runtime, asked }
}

/** A Camunda 7 engine of its own, so no floor holds another test's read. */
function c7() {
  const client = { interceptors: {} } as unknown as Client
  return { engine: { engineId: "c7", client } as RuntimeEngine, owner: client.interceptors }
}

describe("the process a list reads", () => {
  it("reads which process the key names once in the floor's 30 s, for every page of either list", async () => {
    const { runtime, asked } = runtimeAsked()
    const { engine } = c7()

    const first = await listedProcessOf(engine, runtime, { process: LABEL })
    const later = await listedProcessOf(engine, runtime, { process: LABEL, after: "50" })
    vi.setSystemTime(Date.now() + SCREEN_FLOOR_MS - 1)
    const incidents = await listedProcessOf(engine, runtime, { process: LABEL, after: "50:0" })

    expect(first).toStrictEqual({ bpmnProcessId: LABEL, tenantId: null })
    expect(later).toStrictEqual(first)
    expect(incidents).toStrictEqual(first)
    expect(asked).toStrictEqual([null])
  })

  it("reads it again past the floor and after a write to the engine", async () => {
    const { runtime, asked } = runtimeAsked()
    const { engine, owner } = c7()
    const request = { process: LABEL, tenantId: WORLD_TENANT.south }

    await listedProcessOf(engine, runtime, request)
    vi.setSystemTime(Date.now() + SCREEN_FLOOR_MS + 1)
    await listedProcessOf(engine, runtime, request)
    dropAfterWrite(owner)
    await listedProcessOf(engine, runtime, request)

    expect(asked).toStrictEqual([WORLD_TENANT.south, WORLD_TENANT.south, WORLD_TENANT.south])
  })

  it("makes no list older that reads it after another call did", async () => {
    const { runtime, asked } = runtimeAsked()
    const search = vi.spyOn(runtime, "searchInstances")
    const { engine } = c7()
    const list = () =>
      buildProcessInstanceListData(engine, { process: LABEL, scope: "all" }, { runtime })
    await listedProcessOf(engine, runtime, { process: LABEL })
    const start = Date.now()

    vi.setSystemTime(start + 20_000)
    await list()
    vi.setSystemTime(start + 20_000 + SCREEN_FLOOR_MS - 1)
    await list()

    expect(search).toHaveBeenCalledTimes(1)
    expect(asked).toStrictEqual([null])
  })

  it("reads nothing for a later page that names its tenant", async () => {
    const { runtime, asked } = runtimeAsked()

    const later = await listedProcessOf(c7().engine, runtime, {
      process: LABEL,
      tenantId: WORLD_TENANT.north,
      after: "50",
    })

    expect(later).toStrictEqual({ bpmnProcessId: LABEL, tenantId: WORLD_TENANT.north })
    expect(asked).toStrictEqual([])
  })

  it("keeps no refusal of a process the tenant deploys no version of", async () => {
    const { runtime, asked } = runtimeAsked()
    const { engine } = c7()
    const request = { process: "pulse-order", tenantId: WORLD_TENANT.north }

    await expect(listedProcessOf(engine, runtime, request)).rejects.toThrow(
      'Process "pulse-order" has no version in tenant "pulse-north" on engine "c7".',
    )
    await expect(listedProcessOf(engine, runtime, request)).rejects.toThrow(/UNKNOWN|no version/)

    expect(asked).toStrictEqual([WORLD_TENANT.north, WORLD_TENANT.north])
  })
})
