import { afterEach, describe, expect, it, vi } from "vitest"
import type { ActivityCountsData } from "../data/activity-counts-data.js"
import type { ProcessStatsData } from "../data/process-stats-data.js"
import { registerProcessNumberTools } from "./process-numbers.js"
import {
  callTool,
  captureTools,
  registryFor,
  startFakeEngine,
  type FakeEngine,
  type RecordedRequest,
} from "./test-support/fake-engine.js"
import { NOW } from "./test-support/stats-world.js"
import {
  NONE_V1,
  NORTH_V1,
  NORTH_V2,
  SOUTH_V1,
  tenantNumbersWorld,
} from "./test-support/tenant-numbers-world.js"

/**
 * The process number tools per process (owner decision 2026-11-28, W2-5 of #689): `tenantId`, a
 * process's tenant as on every tool, counts the key's process in that tenant alone, every run read
 * narrowed by the engine's tenant filter, its statistics and its versions its own; without it the
 * key counts over every tenant and the answer names the tenants it folds. Each floor keys on the
 * tenant too.
 */

const tools = captureTools(registerProcessNumberTools)

const engines: FakeEngine[] = []
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** A fake engine of the tenant world and its one registry, so its floors hold across calls. */
async function engine() {
  const started = await startFakeEngine({}, tenantNumbersWorld)
  engines.push(started)
  registries.set(started, registryFor(started))
  return started
}

const registries = new Map<FakeEngine, ReturnType<typeof registryFor>>()

async function call<T>(on: FakeEngine, name: string, args: Record<string, unknown>) {
  const config = tools.get(name)
  const registry = registries.get(on)
  if (!config || !registry) throw new Error(`${name} is not registered`)
  return (await callTool(config, registry, args)) as T
}

/** The tenant filter of each request to `path`: its `tenantIdIn`, `none` without a tenant's. */
const tenantsAsked = (requests: readonly RecordedRequest[], path: string) =>
  requests
    .filter((request) => request.path === path)
    .map((request) => request.query.tenantIdIn ?? (request.query.withoutTenantId ? "none" : "-"))

describe("engine_process_stats with a tenant", () => {
  it("counts the key's process in that tenant alone: its versions, runs and root incidents", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const on = await engine()

    const data = await call<ProcessStatsData>(on, "engine_process_stats", {
      processDefinitionKey: "label",
      tenantId: "pulse-north",
      bucket: "day",
    })

    expect(data).toMatchObject({
      processDefinitionKey: "label",
      tenantId: "pulse-north",
      versions: { count: 2, latestVersion: 2, latestDefinitionId: NORTH_V2 },
      now: { running: 4, incidents: 3, withIncident: 3, failedJobs: 3, openTasks: 4 },
    })
    expect(data).not.toHaveProperty("tenants")
    for (const path of ["/process-instance/count", "/job/count", "/task/count"]) {
      expect(new Set(tenantsAsked(on.requests, path))).toEqual(new Set(["pulse-north"]))
    }
    expect(new Set(tenantsAsked(on.requests, "/history/process-instance/count"))).toEqual(
      new Set(["pulse-north"]),
    )
  })

  it("without one counts the key over every tenant and names the tenants it folds", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const on = await engine()

    const data = await call<ProcessStatsData>(on, "engine_process_stats", {
      processDefinitionKey: "label",
      bucket: "day",
    })

    expect(data).toMatchObject({
      tenants: [null, "pulse-north", "pulse-south"],
      versions: { count: 4, latestVersion: 2, latestDefinitionId: NORTH_V2 },
      now: { running: 16, incidents: 7, withIncident: 7, openTasks: 16 },
    })
    expect(data).not.toHaveProperty("tenantId")
    expect(new Set(tenantsAsked(on.requests, "/process-instance/count"))).toEqual(new Set(["-"]))
  })

  it("refuses a tenant that holds no version of the key, never a view of zeros", async () => {
    const on = await engine()

    await expect(
      call(on, "engine_process_stats", {
        processDefinitionKey: "label",
        tenantId: "pulse-east",
        bucket: "day",
      }),
    ).rejects.toThrow('No process definition with key "label" is deployed in tenant "pulse-east"')
  })

  it("keeps a build per tenant on its floor: another tenant's call reads anew", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const on = await engine()
    const args = { processDefinitionKey: "label", bucket: "day" }

    const north = await call<ProcessStatsData>(on, "engine_process_stats", {
      ...args,
      tenantId: "pulse-north",
    })
    const south = await call<ProcessStatsData>(on, "engine_process_stats", {
      ...args,
      tenantId: "pulse-south",
    })
    const again = await call<ProcessStatsData>(on, "engine_process_stats", {
      ...args,
      tenantId: "pulse-north",
    })

    expect([north.now.running, south.now.running, again.now.running]).toEqual([4, 7, 4])
    expect(tenantsAsked(on.requests, "/process-instance/count").sort()).toEqual([
      "pulse-north",
      "pulse-north",
      "pulse-south",
      "pulse-south",
    ])
  })
})

describe("engine_activity_counts with a tenant", () => {
  it("sums the tenant's versions alone onto its latest diagram, its tasks and incidents its own", async () => {
    const on = await engine()

    const data = await call<ActivityCountsData>(on, "engine_activity_counts", {
      processDefinitionKey: "label",
      tenantId: "pulse-north",
    })

    expect(data).toMatchObject({
      tenantId: "pulse-north",
      definitionId: NORTH_V2,
      version: 2,
      versionsCounted: 2,
    })
    const rows = Object.fromEntries(data.activities.map((row) => [row.activityId, row]))
    expect(rows.check).toMatchObject({ running: 4, openTasks: 4 })
    expect(rows.render).toMatchObject({
      incidents: 3,
      latestIncident: { message: "printer offline in pulse-north" },
    })
    const read = on.requests.filter((request) => /\/statistics$/.test(request.path))
    expect(read.map((request) => request.path).sort()).toEqual(
      [NORTH_V1, NORTH_V2].map((id) => `/process-definition/${id}/statistics`).sort(),
    )
    expect(new Set(tenantsAsked(on.requests, "/task/count"))).toEqual(new Set(["pulse-north"]))
    expect(tenantsAsked(on.requests, "/incident")).toEqual(["pulse-north"])
  })

  it("draws one version of the tenant's on its own diagram", async () => {
    const on = await engine()

    const data = await call<ActivityCountsData>(on, "engine_activity_counts", {
      processDefinitionKey: "label",
      tenantId: "pulse-south",
      version: 1,
    })

    expect(data).toMatchObject({ tenantId: "pulse-south", definitionId: SOUTH_V1, version: 1 })
    expect(data.versionsCounted).toBe(1)
  })

  it("without one sums every tenant's versions and names the tenants folded", async () => {
    const on = await engine()

    const data = await call<ActivityCountsData>(on, "engine_activity_counts", {
      processDefinitionKey: "label",
    })

    expect(data).toMatchObject({
      tenants: [null, "pulse-north", "pulse-south"],
      definitionId: NORTH_V2,
      versionsCounted: 4,
    })
    expect(data.activities.find((row) => row.activityId === "check")?.running).toBe(16)
    expect(on.requests.some((request) => request.path.includes(NONE_V1))).toBe(true)
  })

  it("keeps each tenant's counts apart on its floor", async () => {
    const on = await engine()
    const counted = async (tenantId: string) =>
      (
        await call<ActivityCountsData>(on, "engine_activity_counts", {
          processDefinitionKey: "label",
          tenantId,
        })
      ).definitionId

    expect([await counted("pulse-north"), await counted("pulse-south")]).toEqual([
      NORTH_V2,
      SOUTH_V1,
    ])
  })
})

describe("engine_activity_counts with a version and no tenant", () => {
  it("counts that number in every tenant that has it and names exactly those tenants", async () => {
    const on = await engine()

    const data = await call<ActivityCountsData>(on, "engine_activity_counts", {
      processDefinitionKey: "label",
      version: 1,
    })

    expect(data).toMatchObject({
      tenants: [null, "pulse-north", "pulse-south"],
      definitionId: NONE_V1,
      version: 1,
      versionsCounted: 3,
    })
    const rows = Object.fromEntries(data.activities.map((row) => [row.activityId, row]))
    expect(rows.check).toMatchObject({ running: 13, openTasks: 13 })
    expect(rows.render).toMatchObject({
      incidents: 5,
      openTasks: 0,
      latestIncident: { message: "printer offline in pulse-south" },
    })
    const versionsAsked = (path: string, element?: string) =>
      on.requests
        .filter(({ path: at, query }) => at === path && query.taskDefinitionKey === element)
        .map((request) => request.query.processDefinitionId)
        .sort()
    const ones = [NONE_V1, NORTH_V1, SOUTH_V1].sort()
    expect(versionsAsked("/task/count", "check")).toEqual(ones)
    // The render's root incidents lie in the other tenants' version 1 too, whose diagrams the first
    // one's cannot tell (#941): counted in each, as the user task is.
    expect(versionsAsked("/task/count", "render")).toEqual(ones)
    expect(versionsAsked("/incident")).toEqual(ones)
    expect(on.requests.some((request) => request.path.includes(NORTH_V2))).toBe(false)
  })

  it("names the one tenant of a number only it has", async () => {
    const on = await engine()

    const data = await call<ActivityCountsData>(on, "engine_activity_counts", {
      processDefinitionKey: "label",
      version: 2,
    })

    expect(data).toMatchObject({ tenants: ["pulse-north"], definitionId: NORTH_V2 })
    expect(data.versionsCounted).toBe(1)
  })

  it("refuses a number the tenant does not hold, naming the tenant and its numbers", async () => {
    const on = await engine()

    await expect(
      call(on, "engine_activity_counts", {
        processDefinitionKey: "label",
        tenantId: "pulse-south",
        version: 2,
      }),
    ).rejects.toThrow(
      'Version 2 of process definition key "label" is not deployed in tenant "pulse-south" on this engine (its versions there: 1).',
    )
    await expect(
      call(on, "engine_activity_counts", { processDefinitionKey: "label", version: 7 }),
    ).rejects.toThrow(
      'Version 7 of process definition key "label" is not deployed on this engine (its versions: 2, 1).',
    )
  })
})
