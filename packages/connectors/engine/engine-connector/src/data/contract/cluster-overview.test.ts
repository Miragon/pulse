/**
 * The cockpit's overview of a Camunda 8 cluster (#767, slice C2): its two feeds and
 * `engine_open_cockpit`'s overview over the engine contract's runtime of a cluster (the kit's fake
 * world, patched per case), as the server registers them beside nothing else. The processes table
 * is the engine screen's list (D2): running and open incidents per process, its jobs without
 * retries counted per process (cluster-overview.jobs.test.ts), the incidents by type null, a lower
 * bound said as one. The health is the judgement `engine_status`
 * answers (B6), its verdict, counts and causes from one scan; the day's starts and ends from the
 * contract's windows (B3); none (null) where the cluster lists no process to the server.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import {
  BpmnProcessId,
  DefinitionId,
  type DefinitionSummary,
  ElementId,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { clusterIncident, searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import {
  ENGINE_COCKPIT_OVERVIEW_DATA,
  ENGINE_HEALTH_DATA,
  ENGINE_OPEN_COCKPIT,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import { UNJUDGED_HEALTH, UNJUDGED_OVERVIEW } from "../../widgets/cluster-unjudged.test-support.js"

/** Half an hour after the kit's world raised its two incidents (08:00:02 UTC). */
const NOW = new Date("2026-10-21T08:30:00Z")

/** The kit's world, its processes as `definitions` answers them, `patch` over it. */
const listing = (
  definitions: (all: readonly DefinitionSummary[]) => readonly DefinitionSummary[],
  patch: Partial<ProcessRuntime> = {},
) =>
  worldRuntime({
    listDefinitions: () => worldRuntime().listDefinitions().then(definitions),
    ...patch,
  })

afterEach(() => {
  vi.useRealTimers()
})

describe("the overview's processes on a Camunda 8 cluster", () => {
  it("lists the engine screen's processes: running, open incidents and jobs without retries, the types null", async () => {
    const overview = await clusterServer(() => worldRuntime()).call(ENGINE_COCKPIT_OVERVIEW_DATA)
    expect(overview.summary).toEqual({
      totalDefinitions: 3,
      totalRunningInstances: 5,
      totalFailedJobs: 2,
      totalIncidents: 2,
    })
    const rows = overview.definitions as Array<Record<string, unknown>>
    expect(
      rows.map(({ key, instances, incidentCount, failedJobs }) => [
        key,
        instances,
        incidentCount,
        failedJobs,
      ]),
    ).toEqual([
      ["pulse-order", 3, 1, 1],
      ["pulse-label", 1, 1, 1],
      ["pulse-dispatch", 1, 0, 0],
    ])
    expect(rows.every(({ incidents }) => incidents === null)).toBe(true)
    expect(overview.engineId).toBe("c8")
  })

  it("says a process's count that stopped as a lower bound, and the sum with it", async () => {
    const capped = listing((all) =>
      all.map((process) =>
        process.latest.bpmnProcessId === "pulse-order"
          ? { ...process, incidents: 10_000, incidentsAtLeast: true as const }
          : process,
      ),
    )
    const overview = await clusterServer(() => capped).call(ENGINE_COCKPIT_OVERVIEW_DATA)
    expect(overview.summary).toMatchObject({ totalIncidents: 10_001, totalIncidentsAtLeast: true })
    const [first] = overview.definitions as Array<Record<string, unknown>>
    expect(first).toMatchObject({
      key: "pulse-order",
      incidentCount: 10_000,
      incidentCountAtLeast: true,
    })
  })
  // The list and the scan stand on floors of their own, and a cluster's searches lag: the scan may
  // hold an incident of a process the list counts none of, or does not list yet.
  it("counts a process at least its scanned incidents, a process the list lacks in the total, as the health does", async () => {
    const world = worldRuntime()
    const [definitions, { items }] = await Promise.all([
      world.listDefinitions(),
      world.searchIncidents({}, { limit: 100 }),
    ])
    const dispatch = definitions.find(({ latest }) => latest.bpmnProcessId === "pulse-dispatch")
    const fresh = {
      id: DefinitionId("2251799813690001"),
      bpmnProcessId: BpmnProcessId("pulse-new"),
      tenantId: null,
      version: 2,
    }
    const scanned = [
      { ...clusterIncident(0), definition: dispatch!.latest, elementId: ElementId("ship") },
      { ...clusterIncident(1), definition: fresh, elementId: ElementId("pack") },
      ...items,
    ]
    const server = clusterServer(() =>
      worldRuntime({ searchIncidents: () => Promise.resolve({ items: scanned }) }),
    )
    const [overview, health] = await Promise.all([
      server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
      server.call(ENGINE_HEALTH_DATA),
    ])
    const counted = health.summary as Record<string, unknown>
    expect(counted).toMatchObject({ totalIncidents: 4, atLeast: ["totalIncidents"] })
    // The list's processes alone, as the health counts them; the incidents with the scan's.
    expect(overview.summary).toEqual({
      totalDefinitions: counted.totalDefinitions,
      totalRunningInstances: counted.runningInstances,
      totalFailedJobs: 2,
      totalIncidents: counted.totalIncidents,
      totalIncidentsAtLeast: true,
    })
    const rows = overview.definitions as Array<Record<string, unknown>>
    expect(
      rows.map(({ key, incidentCount, incidentCountAtLeast }) => [
        key,
        incidentCount,
        incidentCountAtLeast,
      ]),
    ).toEqual([
      ["pulse-order", 1, undefined],
      ["pulse-label", 1, undefined],
      ["pulse-dispatch", 1, true],
    ])
  })

  it("says no process holds no incident while the scan holds one of it", async () => {
    const order = (await worldRuntime().listDefinitions()).find(
      ({ latest }) => latest.bpmnProcessId === "pulse-order",
    )
    const incident = { ...clusterIncident(0), definition: order!.latest }
    // The list counts no incident of any process yet, the scan holds pulse-order's.
    const lagging = listing((all) => all.map((process) => ({ ...process, incidents: 0 })), {
      searchIncidents: () => Promise.resolve({ items: [incident] }),
    })
    const server = clusterServer(() => lagging)
    const [overview, health] = await Promise.all([
      server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
      server.call(ENGINE_HEALTH_DATA),
    ])
    expect(health).toMatchObject({
      status: "warning",
      summary: { totalIncidents: 1, atLeast: ["totalIncidents"] },
    })
    expect(overview.summary).toMatchObject({ totalIncidents: 1, totalIncidentsAtLeast: true })
    const [first] = overview.definitions as Array<Record<string, unknown>>
    expect(first).toMatchObject({
      key: "pulse-order",
      incidentCount: 1,
      incidentCountAtLeast: true,
    })
  })
})

describe("the overview's health on a Camunda 8 cluster", () => {
  it("judges as engine_status does, counts its processes and its day, and names its causes", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const server = clusterServer(() => worldRuntime())
    const [health, status] = await Promise.all([
      server.call(ENGINE_HEALTH_DATA),
      server.call(ENGINE_STATUS),
    ])
    expect(health.status).toBe(status.status)
    expect(health.status).toBe("warning")
    expect(health.statusRule).toMatch(/^From the cluster's open incidents as exported/)
    expect(health.summary).toEqual({
      totalIncidents: status.rootIncidentsTotal,
      outsideAnyProcess: { count: 0, atLeast: false },
      lastHourIncidents: 2,
      affectedActivities: 2,
      affectedDefinitions: 2,
      runningInstances: 5,
      totalDefinitions: 3,
      started24h: 6,
      completed24h: 1,
      historyRecorded: null,
    })
    const clusters = health.clusters as Array<Record<string, unknown>>
    expect(
      clusters
        .map(({ processDefinitionKeys, incidentCount }) => [processDefinitionKeys, incidentCount])
        .sort(),
    ).toEqual([
      [["pulse-label"], 1],
      [["pulse-order"], 1],
    ])
  })

  it("judges nothing where the cluster lists no process to the server, and says why in its rule", async () => {
    const empty = listing(() => [], { searchIncidents: () => Promise.resolve({ items: [] }) })
    const server = clusterServer(() => empty)
    const [health, overview] = await Promise.all([
      server.call(ENGINE_HEALTH_DATA),
      server.call(ENGINE_COCKPIT_OVERVIEW_DATA),
    ])
    expect(health.statusRule).toMatch(/null where it lists no process to the server/)
    // What the views' tests render (cluster-unjudged.test-support.ts): every count null, never 0.
    expect(health).toEqual({
      ...UNJUDGED_HEALTH,
      statusRule: health.statusRule,
      fetchedAt: health.fetchedAt,
    })
    expect(overview).toEqual(UNJUDGED_OVERVIEW)
    // No verdict and no count for the model, as engine_status answers no total there.
    const facts = await server.facts(ENGINE_OPEN_COCKPIT)
    expect(facts).toMatchObject({
      status: null,
      openRootIncidents: null,
      rootIncidentsLastHour: null,
      affectedActivities: null,
      affectedDefinitions: null,
      runningInstances: null,
      totalDefinitions: null,
      started24h: null,
      completed24h: null,
    })
  })

  it("over a scan cut at its limit: causes and activities unknown, a lower bound said as one", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T12:00:00Z") })
    const search = searchOf(5_000)
    const busy = listing(
      (all) =>
        all.map((process) =>
          process.latest.bpmnProcessId === "pulse-order"
            ? { ...process, incidents: 10_000, incidentsAtLeast: true as const }
            : process,
        ),
      {
        searchIncidents: (_, page) => search(page),
        countInstances: () => Promise.resolve({ count: 10_000, atLeast: true }),
      },
    )
    const health = await clusterServer(() => busy).call(ENGINE_HEALTH_DATA)
    const summary = health.summary as Record<string, unknown>
    expect(summary).toMatchObject({
      atLeast: ["totalIncidents", "started24h", "completed24h"],
      started24h: 10_000,
      completed24h: 10_000,
      affectedActivities: null,
    })
    // The newest 1,000 reach back 17 minutes: the hour is not covered, so it is unknown.
    expect(summary.lastHourIncidents).toBeNull()
    const [top] = health.clusters as Array<Record<string, unknown>>
    expect(top).toMatchObject({
      activityId: "chargePayment",
      incidentType: "JOB_NO_RETRIES",
      incidentCount: null,
      scannedIncidentCount: 1_000,
      processes: [{ processDefinitionKey: "pulse-order" }],
      representativeIncidentId: clusterIncident(0).id,
    })
  })

  it("leaves a day's count it could not read unknown, never 0, and reads it again", async () => {
    let fail = true
    const countInstances = vi.fn((filter: object) =>
      fail ? Promise.reject(new Error("search failed")) : worldRuntime().countInstances(filter),
    )
    const server = clusterServer(() => worldRuntime({ countInstances }))
    const first = await server.call(ENGINE_HEALTH_DATA)
    expect(first.summary).toMatchObject({ started24h: null, completed24h: null })
    fail = false
    const second = await server.call(ENGINE_HEALTH_DATA)
    expect(second.summary).toMatchObject({ started24h: 0, completed24h: 0 })
    expect(countInstances).toHaveBeenCalledTimes(4)
  })
})

describe("engine_open_cockpit's overview on a Camunda 8 cluster", () => {
  it("opens there by default, and tells the model its verdict and counts, lower bounds named", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const capped = listing((all) =>
      all.map((process) =>
        process.latest.bpmnProcessId === "pulse-order"
          ? { ...process, incidents: 10_000, incidentsAtLeast: true as const }
          : process,
      ),
    )
    const facts = await clusterServer(() => capped).facts(ENGINE_OPEN_COCKPIT)
    expect(facts).toMatchObject({
      engine: "c8",
      view: "overview",
      status: "critical",
      openRootIncidents: 10_001,
      openRootIncidentsAtLeast: true,
      totalFailedJobs: 2,
      historyRecorded: null,
    })
    expect(facts).not.toHaveProperty("started24hAtLeast")
  })
})
