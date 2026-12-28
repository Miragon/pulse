/**
 * A Camunda 8 cluster's own floors after a write tool answered on it (S1 of #842): what every
 * caller shares (its incident scan, which `engine_status` and the cockpit read, the overview's
 * health, the cockpit's jobs, a cause and an undivided container's own incidents, the jobs without
 * retries, the open user tasks and the counts per element) goes with the cluster's screen floors
 * when `afterWrite` drops the cluster's backend (`dropAfterWrite`, held in
 * lib/engine/served-engines.c8-writes.test.ts), so a view after a write reads anew instead of
 * replaying a read from before it for 30 s, and `engine_status` never mixes reads from before and
 * after it. The web app's verdict keeps its own floor of 30 s, as on Camunda 7. Until then each
 * answers again.
 */

import { describe, expect, it, vi } from "vitest"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  DefinitionId,
  type DefinitionSummary,
  type JobFilter,
  type ProcessRuntime,
  TenantId,
} from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT } from "@miragon/pulse-engine-core/testing"
import { clusterOf, searchOf, worldRuntime } from "../cluster-incidents.test-support.js"
import { scanClusterIncidents } from "../cluster-incident-scan.js"
import { dropAfterWrite } from "../../lib/engine/per-engine.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { buildCauseListData } from "../screens/cause-list-data.js"
import { buildContractActivityCounts } from "./activity-counts.js"
import { buildClusterCauseData } from "./cluster-cause.js"
import { buildClusterHealthData } from "./cluster-health.js"
import { buildClusterJobsData } from "./cluster-jobs.js"
import { buildClusterProcessData } from "./cluster-process.js"
import { countFailedJobs } from "./job-counts.js"
import { countKeyOpenTasks, countOpenTasks } from "./task-counts.js"

const ORDER = { processDefinitionKey: "pulse-order" }
const JOBS: JobFilter = { bpmnProcessId: BpmnProcessId("pulse-order"), tenantId: null }
const CAUSE = {
  activityId: WORLD_ELEMENT.chargePayment,
  incidentType: "failedTask",
  firstResult: 0,
  maxResults: 50,
}

/** The cause of `searchOf`'s incidents, more of which than a scan reads are open. */
const PAST_ITS_SCAN = { activityId: "chargePayment", incidentType: "JOB_NO_RETRIES" }

/** The kit's world as a cluster, each count of jobs and of open user tasks noted. */
function countingCluster() {
  const world = worldRuntime()
  const jobs = vi.fn((filter: JobFilter) => world.countJobs(filter))
  const tasks = vi.fn(() => Promise.resolve({ count: 3 }))
  const runtime = (): ProcessRuntime => worldRuntime({ countJobs: jobs, countOpenTasks: tasks })
  return { jobs, tasks, ...clusterOf(runtime) }
}

/** A cluster over `runtime` that names its product, as the cockpit's views show it. */
function brandedOver(runtime: () => ProcessRuntime): ResolvedContractEngine {
  const { engine } = clusterOf(runtime)
  const provider = { branding: { displayName: "Camunda 8" } }
  return { ...engine, provider } as ResolvedContractEngine
}

/**
 * The kit's world as a cluster, every container that holds an incident left undivided (so the
 * process view reads a container's own incidents too), each search of incidents and of jobs and
 * each count of instances noted in `searched`.
 */
function searchingCluster() {
  const searched: string[] = []
  const world = worldRuntime()
  const undivided = (id: DefinitionId) =>
    world.getElementStatistics(id).then((rows) =>
      rows.map((one) =>
        one.incidents + one.incidentsInCalledInstances > 0
          ? {
              ...one,
              incidents: one.incidents + one.incidentsInCalledInstances,
              incidentsInCalledInstances: 0,
              undivided: true as const,
            }
          : one,
      ),
    )
  const runtime = (): ProcessRuntime =>
    worldRuntime({
      getElementStatistics: undivided,
      searchIncidents: (filter, page) => {
        searched.push(filter.elementId === undefined ? "incidents" : `at:${filter.elementId}`)
        return world.searchIncidents(filter, page)
      },
      searchJobs: (filter, page) => {
        searched.push("jobs")
        return world.searchJobs(filter, page)
      },
      countInstances: (filter) => {
        searched.push("instances")
        return world.countInstances(filter)
      },
    })
  return { searched, engine: brandedOver(runtime) }
}

/**
 * What `read` searches on a cluster: the first time, again within the floor (nothing), and after a
 * write tool answered on the cluster.
 */
async function searchesAround(read: (engine: ResolvedContractEngine) => Promise<unknown>) {
  const { engine, searched } = searchingCluster()
  await read(engine)
  const first = searched.splice(0)
  await read(engine)
  const again = searched.splice(0)
  dropAfterWrite(engine.backend)
  await read(engine)
  return { first, again, afterWrite: searched.splice(0) }
}

describe("a cluster's shared counts after a write tool answered on it", () => {
  it("count its jobs without retries and its open user tasks anew, and answer again before", async () => {
    const { engine, jobs, tasks } = countingCluster()
    const status = () => Promise.all([countFailedJobs(engine, JOBS), countOpenTasks(engine, {})])

    await status()
    await status()
    expect([jobs.mock.calls.length, tasks.mock.calls.length]).toEqual([1, 1])

    dropAfterWrite(engine.backend)
    await status()
    expect([jobs.mock.calls.length, tasks.mock.calls.length]).toEqual([2, 2])
  })

  it("count a process's elements anew", async () => {
    const { engine, jobs } = countingCluster()

    await buildContractActivityCounts(engine, ORDER)
    const counted = jobs.mock.calls.length
    expect(counted).toBeGreaterThan(0)
    await buildContractActivityCounts(engine, ORDER)
    expect(jobs.mock.calls.length).toBe(counted)

    dropAfterWrite(engine.backend)
    await buildContractActivityCounts(engine, ORDER)
    expect(jobs.mock.calls.length).toBe(2 * counted)
  })

  it("name the tenants of a process's key anew", async () => {
    const world = worldRuntime()
    const listDefinitions = vi.fn(() => world.listDefinitions())
    const { engine } = clusterOf(() => worldRuntime({ listDefinitions }))

    await buildContractActivityCounts(engine, ORDER)
    await buildContractActivityCounts(engine, { ...ORDER, version: 1 })
    expect(listDefinitions).toHaveBeenCalledTimes(1)

    dropAfterWrite(engine.backend)
    await buildContractActivityCounts(engine, ORDER)
    expect(listDefinitions).toHaveBeenCalledTimes(2)
  })

  it.each<[string, (engine: ResolvedContractEngine) => Promise<unknown>]>([
    ["the cause list's", (e) => buildCauseListData(e, { ...PAST_ITS_SCAN, messageSignature: "" })],
    ["the cockpit's", (e) => buildClusterCauseData(e, PAST_ITS_SCAN)],
  ])("count a cause's element and type anew, past what its scan read: %s", async (_, read) => {
    const countIncidents = vi.fn(() => Promise.resolve({ count: 1_200 }))
    const searchIncidents: ProcessRuntime["searchIncidents"] = (_, page) => searchOf(1_200)(page)
    const engine = brandedOver(() => worldRuntime({ searchIncidents, countIncidents }))

    await read(engine)
    await read(engine)
    expect(countIncidents).toHaveBeenCalledTimes(1)

    dropAfterWrite(engine.backend)
    await read(engine)
    expect(countIncidents).toHaveBeenCalledTimes(2)
  })
})

describe("a cluster's open user tasks of a key a status names", () => {
  /** pulse-order's row, in the tenant `tenantId`, with `incidents` open ones. */
  const row = (tenantId: string | null = null, incidents = 0): DefinitionSummary => ({
    latest: {
      id: DefinitionId("2251799813685249"),
      bpmnProcessId: BpmnProcessId("pulse-order"),
      tenantId: tenantId === null ? null : TenantId(tenantId),
      version: 1,
    },
    running: 1,
    withIncident: 0,
    incidents,
  })
  const KEY = { key: "pulse-order", rows: [row()], incidents: false }
  const UNLISTED = { ...KEY, rows: [] }

  it("are read anew after a write tool answered on it, and answer again before", async () => {
    // Each read of a floor asks the cluster for a runtime of its own.
    const { engine, built } = clusterOf(worldRuntime)
    await countKeyOpenTasks(engine, KEY)
    await countKeyOpenTasks(engine, KEY)
    expect(built).toHaveBeenCalledTimes(1)

    dropAfterWrite(engine.backend)
    await countKeyOpenTasks(engine, KEY)
    expect(built).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["of another key", KEY, { ...KEY, key: "pulse-label" }],
    ["in one tenant more", KEY, { ...KEY, rows: [row(), row("north")] }],
    ["whose row shows an incident", KEY, { ...KEY, rows: [row(null, 1)] }],
    ["without a row, by an incident scanned of it", UNLISTED, { ...UNLISTED, incidents: true }],
  ])("are never another's: one %s", async (_what, one, other) => {
    const { engine, built } = clusterOf(worldRuntime)
    await countKeyOpenTasks(engine, one)
    await countKeyOpenTasks(engine, other)
    expect(built).toHaveBeenCalledTimes(2)
  })
})

describe("a cluster's shared reads after a write tool answered on it", () => {
  it.each<[string, (engine: ResolvedContractEngine) => Promise<unknown>, string]>([
    ["its incident scan, which engine_status reads", (e) => scanClusterIncidents(e), "incidents"],
    [
      "the overview's health",
      (e) => buildClusterHealthData(e, DEFAULT_VERDICT_THRESHOLDS),
      "incidents",
    ],
    ["the cockpit's jobs", (e) => buildClusterJobsData(e, {}), "jobs"],
    ["a cause", (e) => buildClusterCauseData(e, CAUSE), `at:${WORLD_ELEMENT.chargePayment}`],
    [
      "an undivided container's own incidents",
      (e) => buildClusterProcessData(e, { processDefinitionKey: "pulse-dispatch" }),
      `at:${WORLD_ELEMENT.printShippingLabel}`,
    ],
  ])("read %s anew, and answer again before", async (_, read, search) => {
    const { first, again, afterWrite } = await searchesAround(read)
    expect(first).toContain(search)
    expect(again).toEqual([])
    expect(afterWrite).toContain(search)
  })
})
