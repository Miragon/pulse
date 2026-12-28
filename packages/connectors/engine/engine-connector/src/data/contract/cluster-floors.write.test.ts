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
  type DefinitionId,
  type JobFilter,
  type ProcessRuntime,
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
import { countOpenTasks } from "./task-counts.js"

const ORDER = { processDefinitionKey: "pulse-order" }
const JOBS: JobFilter = { bpmnProcessId: BpmnProcessId("pulse-order"), tenantId: null }
const CAUSE = {
  activityId: WORLD_ELEMENT.chargePayment,
  incidentType: "failedTask",
  firstResult: 0,
  maxResults: 50,
}

/** The kit's world as a cluster, each count of jobs and of open user tasks noted. */
function countingCluster() {
  const world = worldRuntime()
  const jobs = vi.fn((filter: JobFilter) => world.countJobs(filter))
  const tasks = vi.fn(() => Promise.resolve({ count: 3 }))
  const runtime = (): ProcessRuntime => worldRuntime({ countJobs: jobs, countOpenTasks: tasks })
  return { jobs, tasks, ...clusterOf(runtime) }
}

/**
 * The kit's world as a cluster, every container that holds an incident left undivided (so the
 * process view reads a container's own incidents too), each search of incidents and of jobs noted
 * in `searched`.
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
    })
  const { engine } = clusterOf(runtime)
  const named = { ...engine, provider: { branding: { displayName: "Camunda 8" } } }
  return { searched, engine: named as ResolvedContractEngine }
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

  it("count a cause's element and type anew, past what its walk read", async () => {
    const countIncidents = vi.fn(() => Promise.resolve({ count: 1_200 }))
    const searchIncidents: ProcessRuntime["searchIncidents"] = (_, page) => searchOf(1_200)(page)
    const { engine } = clusterOf(() => worldRuntime({ searchIncidents, countIncidents }))
    const cause = { activityId: "chargePayment", incidentType: "JOB_NO_RETRIES" }

    await buildCauseListData(engine, { ...cause, messageSignature: "" })
    await buildCauseListData(engine, { ...cause, messageSignature: "" })
    expect(countIncidents).toHaveBeenCalledTimes(1)

    dropAfterWrite(engine.backend)
    await buildCauseListData(engine, { ...cause, messageSignature: "" })
    expect(countIncidents).toHaveBeenCalledTimes(2)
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
