/**
 * The same numbers on every surface (D2): the cockpit's overview on a Camunda 8 cluster (#767, slice
 * C2), its health and its processes, the counterpart of Camunda 7's health-data.numbers.test.ts.
 * c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9
 * with its two open incidents) served on loopback and read over the server's own Camunda 8 wire at
 * the recording's instant (recorded-cluster.test-support.ts). The health asks only what the
 * recording answers and gives exactly the health it expects, judged as it expects at the two
 * thresholds on the world's edge, beside `engine_status` and the web app's verdict. Its verdict and
 * its open root incidents are `engine_status`'s, its causes `engine_status`'s incident groups, each
 * as new as its groups' newest, its affected activities those groups' elements, its last hour and
 * each cause's newest incident the model's incident list's (`engine_get_screen` `incidents`),
 * its processes, running instances and the processes that hold an incident the web app's engine
 * screen's, and its day counts what `engine_process_stats` gives each process the screen lists for
 * its last 24 hours, summed. The overview's table is the engine screen's list and `engine_status`'s
 * processes, its total the health's; `engine_open_cockpit` opens on both, as the chat shows them.
 * Where the cluster stopped counting (Elasticsearch past 10,000, `capped`), each surface says the
 * same count is a lower bound.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import { ENGINE_HEALTH_DATA, ENGINE_OPEN_COCKPIT } from "../../tool-names.js"
import type { CockpitAppData, EngineHealthData } from "../../view-models.js"
import type { Count } from "../process-stats-data.js"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import {
  type OverviewReads,
  readIncidents,
  readOverview,
} from "../../lib/core-adapter/c8-cockpit-reads.test-support.js"
import { statusOf } from "../../lib/core-adapter/c8-status.test-support.js"
import {
  atRecordedInstant,
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
  filterOf,
} from "./recorded-cluster.test-support.js"

beforeEach(atRecordedInstant)
afterEach(closeRecordedClusters)

const { expected } = C8_STATUS_ENGINE

/** A count's value, a lower bound's too; null where unknown. */
const valueOf = (count: Count) =>
  typeof count === "object" && count !== null ? count.atLeast : count

/** Whether a count is a lower bound. */
const isAtLeast = (count: Count) => typeof count === "object" && count !== null

/** The sum of `counts`, a lower bound where one is, as the overview counts the cluster at once. */
function summed(counts: readonly Count[]) {
  return {
    value: counts.reduce<number>((sum, count) => sum + (valueOf(count) ?? 0), 0),
    atLeast: counts.some(isAtLeast),
  }
}

/** The overview's reads, then the model's incident list of the whole cluster, as recorded. */
async function readHealthBeside(read: ClusterRead) {
  const reads = await readOverview(read)
  const { list } = await readIncidents(read, {})
  return { ...reads, list }
}

type HealthReads = Awaited<ReturnType<typeof readHealthBeside>>

/**
 * The overview's last hour, affected activities and each cause's newest incident, held to the
 * model's incident list and `engine_status`'s groups, each whole here.
 */
function holdScanned({ health, status, list }: HealthReads) {
  const { summary } = health
  expect([status.truncated, list.next, list.part]).toEqual([undefined, null, undefined])
  const since = Date.now() - 60 * 60 * 1000
  expect(summary.lastHourIncidents).toBe(
    list.rows.filter(({ createdAt }) => Date.parse(createdAt) >= since).length,
  )
  expect(summary.affectedActivities).toBe(
    new Set(status.incidents.map(({ activityId }) => activityId)).size,
  )
  for (const cause of health.clusters) {
    const { activityId, incidentType } = cause
    const groups = status.incidents.filter(
      (group) => group.activityId === activityId && group.type === incidentType,
    )
    const [newest] = list.rows.filter(
      (row) => row.elementId === activityId && row.type === incidentType,
    )
    expect([cause.latestIncident, cause.representativeIncidentId], cause.id).toEqual([
      groups
        .map(({ lastAt }) => lastAt)
        .sort()
        .at(-1),
      newest?.id,
    ])
  }
}

/** The overview's health, held to what the model and the web app show over the same reads. */
function holdHealth(reads: HealthReads) {
  const { health, status, verdict, screen, stats } = reads
  const { summary } = health
  expect(health.status).toBe(status.status)
  expect(verdict.status).toBe(status.status)
  expect(summary.totalIncidents).toBe(status.rootIncidentsTotal)
  expect(summary.atLeast?.includes("totalIncidents") === true).toBe(
    status.rootIncidentsAtLeast === true,
  )
  expect([summary.totalDefinitions, summary.runningInstances]).toEqual([
    screen.processes.length,
    screen.processes.reduce((sum, { running }) => sum + running, 0),
  ])
  expect(summary.affectedDefinitions).toBe(
    screen.processes.filter(({ incidents }) => incidents > 0).length,
  )
  for (const [count, last24h] of [
    ["started24h", (s: (typeof stats)[number]) => s.now.startedLast24h],
    ["completed24h", (s: (typeof stats)[number]) => s.now.endedLast24h],
  ] as const) {
    const { value, atLeast } = summed(stats.map(last24h))
    expect([summary[count], summary.atLeast?.includes(count) === true], count).toEqual([
      value,
      atLeast,
    ])
  }
  // Its causes are engine_status's groups: where, which type, how many, in which process.
  const groupOf = (row: readonly [string, string, number | null, string | undefined]) =>
    row.join(" ")
  expect(
    health.clusters
      .map(({ activityId, incidentType, incidentCount, processDefinitionKeys }) =>
        groupOf([activityId, incidentType, incidentCount, processDefinitionKeys[0]]),
      )
      .sort(),
  ).toEqual(
    status.incidents
      .map(({ activityId, type, count, processDefinitionKey }) =>
        groupOf([activityId, type, count, processDefinitionKey]),
      )
      .sort(),
  )
  holdScanned(reads)
}

/** The overview's table, held to the engine screen's list and engine_status's processes. */
function holdProcesses({ definitions, health, status, screen }: OverviewReads) {
  const rows = definitions.definitions.map((row) => [
    row.key,
    row.instances,
    row.incidentCount,
    row.incidentCountAtLeast === true,
  ])
  expect(rows.sort()).toEqual(
    screen.processes
      .map((row) => [row.bpmnProcessId, row.running, row.incidents, row.incidentsAtLeast === true])
      .sort(),
  )
  expect(rows.map(([key, instances, incidents]) => [key, instances, incidents]).sort()).toEqual(
    status.definitions.map(({ key, instances, incidents }) => [key, instances, incidents]).sort(),
  )
  expect(definitions.summary).toMatchObject({
    totalDefinitions: health.summary.totalDefinitions,
    totalRunningInstances: health.summary.runningInstances,
    totalIncidents: health.summary.totalIncidents,
  })
  expect(definitions.summary.totalIncidentsAtLeast === true).toBe(
    health.summary.atLeast?.includes("totalIncidents") === true,
  )
  // Its jobs without retries are engine_status's per process (cluster-failed-jobs.numbers.test.ts).
  const failed = (rows: readonly { key: string; failedJobs: number | null }[]) =>
    rows.map(({ key, failedJobs }) => [key, failedJobs]).sort()
  expect(failed(definitions.definitions)).toEqual(failed(status.definitions))
  expect(definitions.definitions.every(({ incidents }) => incidents === null)).toBe(true)
}

describe("the overview's health on the recorded cluster", () => {
  it("asks only what the cluster answered and gives the health the recording expects", async () => {
    const { engine, read } = await bootRecordedCluster()
    expect(await read<EngineHealthData>(ENGINE_HEALTH_DATA, {})).toEqual(expected.health)
    expect(engine.unanswered).toEqual([])
  })

  it.each(expected.atEdges.map((edge) => [edge.criticalIncidents, edge] as const))(
    "judges as the recording expects, critical from %i open root incidents on the world's edge",
    async (criticalIncidents, edge) => {
      const { engine, judgingAt } = await bootRecordedCluster()
      const server = judgingAt(criticalIncidents)
      const [health, status] = await Promise.all([server.health(), server.status()])
      expect([statusOf(health), statusOf(status)]).toEqual([edge.health, edge.engineStatus])
      expect(engine.unanswered).toEqual([])
    },
  )

  it("judges and counts as engine_status, the web app's verdict and engine screen and engine_process_stats do", async () => {
    const { engine, read } = await bootRecordedCluster()
    const reads = await readHealthBeside(read)
    holdHealth(reads)
    // The kit's world: two open incidents, a cause each, in two of three processes; five
    // instances running of the six it started, one ended.
    expect(reads.health.summary).toMatchObject({
      totalIncidents: 2,
      affectedActivities: 2,
      affectedDefinitions: 2,
      lastHourIncidents: 2,
      runningInstances: 5,
      totalDefinitions: 3,
      started24h: 6,
      completed24h: 1,
    })
    expect(reads.health.summary).not.toHaveProperty("atLeast")
    expect(engine.unanswered).toEqual([])
  })
})

describe("the overview's processes on the recorded cluster", () => {
  it("opens the cockpit on the overview, its start the health's and the processes' feeds", async () => {
    const { engine, read } = await bootRecordedCluster()
    const app = await read<CockpitAppData>(ENGINE_OPEN_COCKPIT, {})
    const { health, definitions } = await readOverview(read)
    expect(app.start?.view.section).toBe("overview")
    expect(app.start?.data).toEqual({ health, definitions })
    expect(engine.unanswered).toEqual([])
  })

  it("are the engine screen's and engine_status's, their total the health's", async () => {
    const { engine, read } = await bootRecordedCluster()
    const reads = await readOverview(read)
    holdProcesses(reads)
    expect(reads.definitions.summary).not.toHaveProperty("totalIncidentsAtLeast")
    expect(engine.unanswered).toEqual([])
  })
})

/** Whether `recorded` counts pulse-order's open incidents. */
const ordersIncidents = (recorded: RecordedAnswer) =>
  recorded.path === "/v2/incidents/search" &&
  filterOf(recorded).processDefinitionId === "pulse-order"

/** Whether `recorded` counts instances started or ended in a window up to the instant. */
function dayCount(recorded: RecordedAnswer): boolean {
  if (recorded.path !== "/v2/process-instances/search") return false
  const { startDate, endDate } = filterOf(recorded) as Record<string, { $gte?: string } | undefined>
  const since = new Date(Date.parse(C8_STATUS_ENGINE.asOf) - 24 * 60 * 60 * 1000).toISOString()
  return startDate?.$gte === since || endDate?.$gte === since
}

describe("a lower bound on the recorded cluster: where the cluster stopped counting", () => {
  it("counts pulse-order's open incidents at least as many on the health, the table and every surface beside", async () => {
    const { engine, read } = await bootRecordedCluster(capped(ordersIncidents))
    const reads = await readHealthBeside(read)
    holdHealth(reads)
    holdProcesses(reads)
    expect(reads.health.summary.atLeast).toContain("totalIncidents")
    expect(reads.definitions.definitions.find(({ key }) => key === "pulse-order")).toMatchObject({
      incidentCount: 1,
      incidentCountAtLeast: true,
    })
    expect(engine.unanswered).toEqual([])
  })

  it("counts the day's starts and ends at least as many, as each process's last 24 hours", async () => {
    const { engine, read } = await bootRecordedCluster(capped(dayCount))
    const reads = await readHealthBeside(read)
    holdHealth(reads)
    expect(reads.health.summary.atLeast).toEqual(["started24h", "completed24h"])
    expect(engine.unanswered).toEqual([])
  })
})
