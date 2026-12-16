/**
 * `engine_process_stats` on a Camunda 8 cluster (#767, slice B4) over the kit's world with its
 * tenant world's instances (`FakeWorld.seedWithTenants`): pulse-label runs without a tenant, in
 * pulse-north and in both versions of pulse-south, each instance waiting on an incident. Without
 * `tenantId` the key's process in every tenant, folded and listed in `tenants`, its counts by the
 * key alone; with it the process in that tenant, its counts by the filter's tenant (#767 B7), so
 * another tenant's runs of the key never count; a tenant that holds no version of the key refused.
 * What holds now is what the web app's process screen of each tenant's process shows, summed over
 * its versions (D2).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import type * as EngineRuntime from "../lib/engine/engine-runtime.js"
import { textOf } from "./test-support/cluster-counts.js"
import { statsServer } from "./test-support/cluster-stats.js"

const runtime = vi.hoisted(() => ({ current: {} }))

vi.mock("../lib/engine/engine-runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof EngineRuntime>()),
  runtimeOf: () => runtime.current,
}))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-10-21T12:00:00.000Z") })
})

afterEach(() => {
  runtime.current = {}
  vi.useRealTimers()
})

const LABEL = { processDefinitionKey: "pulse-label", bucket: "day", from: "2026-10-21" }

/** What a process screen shows now, summed over its versions. */
const shown = (...screens: readonly ProcessScreenData[]) => ({
  running: screens.flatMap(({ versions }) => versions).reduce((sum, v) => sum + v.running, 0),
  withIncident: screens
    .flatMap(({ versions }) => versions)
    .reduce((sum, v) => sum + v.withIncident, 0),
})

describe("engine_process_stats on a cluster, a key in several tenants", () => {
  it("folds every tenant without tenantId, counting by the key alone", async () => {
    const { asked, stats, screen } = statsServer(runtime)

    const data = await stats(LABEL)
    const none = await screen({ processDefinitionKey: "pulse-label" })
    const north = await screen({ processDefinitionKey: "pulse-label", tenantId: "pulse-north" })
    const south = await screen({ processDefinitionKey: "pulse-label", tenantId: "pulse-south" })

    expect(data).toMatchObject({
      tenants: [null, "pulse-north", "pulse-south"],
      versions: { count: 4, latestVersion: 2 },
      now: { running: 4, incidents: 4, withIncident: 4, startedLast24h: 4, endedLast24h: 0 },
      totals: { started: 4, ended: 0 },
    })
    expect(data).not.toHaveProperty("tenantId")
    expect(data.now).toMatchObject(shown(none, north, south))
    expect(asked.counts.every((filter) => !("tenantId" in filter))).toBe(true)
  })

  it("counts the process in the tenant named, by the filter's tenant", async () => {
    const { asked, stats, screen } = statsServer(runtime)

    const data = await stats({ ...LABEL, tenantId: "pulse-south" })
    const south = await screen({ processDefinitionKey: "pulse-label", tenantId: "pulse-south" })

    expect(data).toMatchObject({
      tenantId: "pulse-south",
      versions: { count: 2, latestVersion: 2 },
      now: { running: 2, incidents: 2, withIncident: 2, startedLast24h: 2 },
      totals: { started: 2, ended: 0 },
    })
    expect(data).not.toHaveProperty("tenants")
    expect(data.now).toMatchObject(shown(south))
    expect(asked.counts.length).toBeGreaterThan(0)
    for (const filter of asked.counts) {
      expect(filter).toMatchObject({ bpmnProcessId: "pulse-label", tenantId: "pulse-south" })
    }
  })

  it("counts the open incidents by the tenant's versions where the list has no row of it yet", async () => {
    // A process deployed since the list's read: its versions' own counts, 3 open incidents each.
    const lagging = (engine: ProcessRuntime): Partial<ProcessRuntime> => ({
      listDefinitions: async () =>
        (await engine.listDefinitions()).filter(
          ({ latest }) =>
            latest.bpmnProcessId !== "pulse-label" || latest.tenantId !== "pulse-south",
        ),
      listVersions: async (process, tenant) =>
        (await engine.listVersions(process, tenant)).map((version) => ({
          ...version,
          incidents: 3,
        })),
    })
    const { asked, stats } = statsServer(runtime, { patch: lagging })

    const data = await stats({ ...LABEL, tenantId: "pulse-south" })

    expect(data.now).toMatchObject({ running: 2, incidents: 6, withIncident: 2 })
    expect(asked.versions).toContain("pulse-label@pulse-south")
  })

  it("refuses a tenant that holds no version of the key, never a view of zeros", async () => {
    const { call } = statsServer(runtime)

    const result = await call({
      ...LABEL,
      processDefinitionKey: "pulse-order",
      tenantId: "pulse-north",
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(
      'No process definition with key "pulse-order" is deployed in tenant "pulse-north" on this engine.',
    )
  })
})
