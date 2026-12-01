/**
 * The gap a Camunda 7 engine's history leaves in the model's list of a process across its versions
 * in its tenant (instance-list-form.ts, #767 B7), over the kit's fake engine with its tenants'
 * instances: the runtime's count of the process's runs in its tenant (`countRunningInstances`, by
 * the tenant the engine gives a run, as the history reads it), then the history's count of the
 * same. The definition statistics, which count a run of a shared definition under its version's
 * tenant where a tenant id provider gave it one of its own, are never read for a process, so they
 * name no gap the history does not have. A version's and the whole engine's gaps are
 * instance-list-form.test.ts.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import type { TenantQuery } from "@miragon/pulse-c7-core"
import type { InstanceFilter, ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  WORLD_TENANT,
} from "@miragon/pulse-engine-core/testing"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import type { StatisticsRead } from "../statistics-floor.js"
import { buildInstanceListForm } from "./instance-list-form.js"

/** The runtime's count of a key's runs, of one tenant's where `tenant` names one. */
type RunningCount = (key: string, tenant?: TenantQuery) => Promise<number>

const reads = vi.hoisted(() => {
  const noneRunning: RunningCount = () => Promise.resolve(0)
  return {
    runtime: {} as ProcessRuntime,
    running: noneRunning,
    statistics: (): Promise<unknown> => Promise.reject(new Error("no statistics")),
  }
})

vi.mock("../../lib/engine/engine-runtime.js", () => ({ runtimeOf: () => reads.runtime }))

vi.mock("../statistics-floor.js", () => ({ readStatistics: () => reads.statistics() }))

vi.mock("../process-incidents-data.js", () => ({
  countRunningInstances: (_client: Client, key: string, tenant?: TenantQuery) =>
    reads.running(key, tenant),
}))

afterEach(() => {
  reads.statistics = () => Promise.reject(new Error("no statistics"))
})

const LABEL = "pulse-label"

/**
 * The order of the gap's reads, the runtime's count of `running` runs first, then the history's
 * count; the statistics, where read, count `statistics` runs of the label's version without a
 * tenant, as they count the runs of a shared definition.
 */
function world(running: number, statistics = running): string[] {
  const asked: string[] = []
  const seeded = FakeWorld.seedWithTenants()
  const engine = new FakeEngine(seeded.state)
  reads.runtime = new PatchedRuntime(engine, {
    countInstances: (filter: InstanceFilter) => {
      if (filter.lifecycle === undefined && filter.withIncident === undefined) {
        asked.push(`history ${String(filter.bpmnProcessId)} ${String(filter.tenantId)}`)
      }
      return engine.countInstances(filter)
    },
  })
  reads.running = (key, tenant) => {
    asked.push(`runtime ${key} ${JSON.stringify(tenant)}`)
    return Promise.resolve(running)
  }
  reads.statistics = () => {
    asked.push("statistics")
    const label = seeded.world.definitionIds["label@1"]
    const definition = { id: label, key: LABEL, tenantId: null }
    return Promise.resolve({
      rows: [{ definition, instances: statistics }],
      readAt: 0,
    } as unknown as StatisticsRead)
  }
  return asked
}

/** A Camunda 7 engine of its own, so no floor holds another test's read. */
const c7 = (): RuntimeEngine => ({ engineId: "c7", client: {} as Client }) as RuntimeEngine

describe("a process's list on a Camunda 7 engine whose history misses its runs", () => {
  it("names the gap of the process in its tenant: the runtime's runs there, then the history's count", async () => {
    const asked = world(5)

    const data = await buildInstanceListForm(c7(), {
      scope: "all",
      process: LABEL,
      tenantId: WORLD_TENANT.south,
    })

    expect(data.counts).toMatchObject({ running: 2, all: 2 })
    expect(data.historyGap).toStrictEqual({ running: 5, counted: 2 })
    expect(asked).toStrictEqual([
      `runtime ${LABEL} {"tenantIdIn":"${WORLD_TENANT.south}"}`,
      `history ${LABEL} ${WORLD_TENANT.south}`,
    ])
  })

  it("names the gap of the process its key names without a tenant against its runs of none", async () => {
    const asked = world(3)

    const data = await buildInstanceListForm(c7(), { scope: "all", process: LABEL })

    expect(data.historyGap).toStrictEqual({ running: 3, counted: 1 })
    expect(asked).toStrictEqual([
      `runtime ${LABEL} {"withoutTenantId":true}`,
      `history ${LABEL} null`,
    ])
  })

  it("names none where the runtime runs as many as the history holds, whatever the statistics count", async () => {
    const asked = world(1, 4)

    const data = await buildInstanceListForm(c7(), { scope: "all", process: LABEL })

    expect(data).not.toHaveProperty("historyGap")
    expect(asked).not.toContain("statistics")
  })
})
