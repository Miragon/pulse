import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "./engine-goldens/fake-c8-cluster.js"
import { NOW } from "./engine-goldens/goldens.js"
import { type ClusterOperation, clusterAnswer } from "./engine-goldens/medium-c8-routes.js"
import { MediumCluster } from "./engine-goldens/medium-c8-world.js"

/**
 * The chat's cockpit on a Camunda 8 cluster (#767, slices C2 to C5 and C7), over the real boot
 * with a camunda8 profile of the client credentials grant against a loopback cluster of the medium
 * world (four of its processes, payment's outage past 10,000 incidents) and its token endpoint: a
 * server of the cluster alone opens its overview by default, its incidents, a process, its instance
 * list, an instance and its history, and a cause, through the cluster's search API. The overview's
 * processes are the web app's engine screen's (D2), its verdict and its total the ones
 * `engine_status` judges, the incidents' cards the model's incident list's, a process's running
 * instances its process screen's, its counts per element and its incidents per activity
 * `engine_activity_counts`', the instance list's rows and counts the model's process list's, a
 * process's jobs without retries `engine_status`'s and `engine_process_stats`' (#841 J5), each
 * lower bound said as one; an instance and its history are the model's instance screen's: its root
 * incidents, its path counted whole; a cause's count is the contract's past its scan; an incident
 * by its id opens at the instance that holds it, the incident in focus, one the cluster does not
 * hold open refused; its jobs (#841 J4) list the open jobs, those without retries first, counted
 * as the cluster counts them, payment's outage past 10,000, and page by cursor. That no view of
 * the cockpit refuses such an engine, dialect-refusal.e2e.test.ts holds.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

type Data = Record<string, unknown>

describe("the cockpit's overview, incidents, process, instances, instance, a cause and an incident on a Camunda 8 cluster", () => {
  const cluster = new MediumCluster({ keys: 4, outage: true })
  let c8: FakeC8Cluster
  let server: BootedServer
  const sent: ClusterOperation[] = []

  /** A tool's result on the cluster, which must not fail. */
  async function call(name: string, args: Data = {}) {
    const result = await server.client.callTool({ name, arguments: args })
    expect(result.isError, textOf(result)).not.toBe(true)
    return result
  }

  beforeAll(async () => {
    for (const level of ["info", "warn", "log"] as const) {
      vi.spyOn(console, level).mockImplementation(() => {})
    }
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    c8 = await startC8Cluster(clusterAnswer(cluster, ENGINE, sent))
    server = await bootServer({
      env: {
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({ profiles: { [ENGINE]: c8.profile(SECRET) } }),
        [SECRET]: "secret-of-prod-1",
      },
    })
  })

  afterAll(async () => {
    await server?.close()
    await c8?.close()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("opens the overview by default: the engine screen's processes, engine_status's verdict", async () => {
    const opened = await call("engine_open_cockpit")
    const { start } = opened.structuredContent as {
      start: { view: { section: string }; data: { health: Data; definitions: Data } }
    }
    expect(start.view.section).toBe("overview")
    const [screen, status] = await Promise.all([
      call("engine_screen_processes_data", { engine: ENGINE }),
      call("engine_status", { engine: ENGINE }),
    ])
    const { processes } = JSON.parse(textOf(screen)) as { processes: Data[] }
    const rows = start.data.definitions.definitions as Data[]
    const figures = (row: Data, ...keys: string[]) => keys.map((key) => row[key] ?? false)
    expect(rows.map((row) => figures(row, "key", "instances", "incidentCount")).sort()).toEqual(
      processes.map((row) => figures(row, "bpmnProcessId", "running", "incidents")).sort(),
    )
    expect(rows.map((row) => figures(row, "key", "incidentCountAtLeast")).sort()).toEqual(
      processes.map((row) => figures(row, "bpmnProcessId", "incidentsAtLeast")).sort(),
    )
    const triage = JSON.parse(textOf(status)) as Data
    // Each process's jobs without retries are engine_status's, payment's past 10,000 (#841 J5).
    const failed = (row: Data) => figures(row, "key", "failedJobs", "failedJobsAtLeast")
    expect(rows.map(failed).sort()).toEqual((triage.definitions as Data[]).map(failed).sort())
    expect(rows.find(({ key }) => key === "payment")).toMatchObject({
      failedJobs: 10_000,
      failedJobsAtLeast: true,
    })
    const { health } = start.data
    expect(health.status).toBe(triage.status)
    expect(health.summary).toMatchObject({ totalIncidents: triage.rootIncidentsTotal })
    expect(JSON.parse(textOf(opened))).toMatchObject({
      engine: ENGINE,
      view: "overview",
      status: triage.status,
      openRootIncidents: triage.rootIncidentsTotal,
      openRootIncidentsAtLeast: triage.rootIncidentsAtLeast,
      totalFailedJobs: (start.data.definitions.summary as Data).totalFailedJobs,
      totalFailedJobsAtLeast: true,
    })
  })

  it("opens the incidents: the model's incident list's processes and sum, a lower bound as one", async () => {
    const opened = await call("engine_open_cockpit", { view: "incidents" })
    const { start } = opened.structuredContent as {
      start: { view: { section: string }; data: Data }
    }
    expect(start.view.section).toBe("incidents")
    const screen = await call("engine_get_screen", { engine: ENGINE, screen: "incidents" })
    const { totals } = (screen.structuredContent as { data: { totals: Data } }).data
    expect(start.data).toMatchObject({
      totalCount: totals.incidents,
      totalCountAtLeast: totals.incidentsAtLeast,
      processCount: totals.processes,
      engineId: ENGINE,
    })
    const operations = sent.map(({ operation }) => operation)
    expect(operations).toEqual(
      expect.arrayContaining(["POST /v2/process-definitions/search", "POST /v2/incidents/search"]),
    )
  })

  it("opens a process: its process screen's running instances, engine_activity_counts' elements, a lower bound as one", async () => {
    const opened = await call("engine_open_cockpit", {
      view: "process-detail",
      processDefinitionKey: "payment",
    })
    const { start } = opened.structuredContent as {
      start: { view: { section: string }; data: Data }
    }
    expect(start.view.section).toBe("process-detail")
    const [screen, counts, numbers] = await Promise.all([
      call("engine_screen_process_data", { engine: ENGINE, process: "payment" }),
      call("engine_activity_counts", { engine: ENGINE, processDefinitionKey: "payment" }),
      call("engine_process_stats", {
        engine: ENGINE,
        processDefinitionKey: "payment",
        bucket: "day",
      }),
    ])
    const { now } = JSON.parse(textOf(numbers)) as { now: Data }
    const { versions, selected } = JSON.parse(textOf(screen)) as {
      versions: Array<{ running: number }>
      selected: { id: string; version: number }
    }
    const { activities } = JSON.parse(textOf(counts)) as { activities: Data[] }
    const data = start.data
    expect(data).toMatchObject({
      processDefinitionKey: "payment",
      diagramDefinitionId: selected.id,
      diagramVersion: selected.version,
      runningInstances: versions.reduce((sum, { running }) => sum + running, 0),
      incidentCountAtLeast: true,
      failedJobs: now.failedJobs,
      failedJobsAtLeast: now.failedJobsAtLeast,
      engineId: ENGINE,
    })
    expect(now).toMatchObject({ failedJobs: 10_000, failedJobsAtLeast: true })
    expect(data.incidentCount).toBeGreaterThanOrEqual(10_000)
    // Its incidents per activity are those raised at each element as the counts count them (C7).
    const groups = (data.activities as Data[]).map((a) => [a.activityId, a.incidentCount])
    expect(groups).toEqual(
      activities
        .filter(({ incidents }) => Number(incidents) > 0)
        .map(({ activityId, incidents }) => [activityId, incidents])
        .sort((a, b) => Number(b[1]) - Number(a[1])),
    )
    const rows = (data.elements as { activities: Data[] }).activities
    expect(rows.map(({ activityId, running }) => [activityId, running])).toEqual(
      activities.map(({ activityId, running }) => [activityId, running]),
    )
    expect(JSON.parse(textOf(opened))).toMatchObject({
      view: "process-detail",
      rootIncidentCount: data.incidentCount,
      rootIncidentCountAtLeast: true,
      failedJobs: 10_000,
      failedJobsAtLeast: true,
    })
  })

  it("opens an instance and its history: the model's instance screen, its path counted whole", async () => {
    const [version] = cluster.versionsOf("payment")
    const key = cluster.keyOf({ version, n: 0, ended: false })
    const screen = await call("engine_get_screen", {
      engine: ENGINE,
      screen: "instance",
      processInstanceId: key,
    })
    const { data } = screen.structuredContent as {
      data: { incidents: unknown[]; path: unknown[]; cut?: string[] }
    }
    const instance = await call("engine_open_cockpit", {
      view: "instance-detail",
      processInstanceId: key,
    })
    const { start } = instance.structuredContent as {
      start: { view: { section: string }; data: Data }
    }
    expect(start.view.section).toBe("instance-detail")
    expect(start.data).toMatchObject({
      instance: { id: key },
      incidentCount: data.incidents.length,
      activityTree: null,
      engineId: ENGINE,
    })
    expect(JSON.parse(textOf(instance))).toMatchObject({
      view: "instance-detail",
      rootIncidentCount: data.incidents.length,
    })
    const history = await call("engine_open_cockpit", { view: "history", processInstanceId: key })
    expect((history.structuredContent as { start: { data: Data } }).start.data).toMatchObject({
      totalActivities: data.path.length,
      newestSteps: true,
    })
  })

  it("opens the instances: the model's process list's rows and counts, a lower bound as one", async () => {
    const args = { processDefinitionKey: "payment" }
    const opened = await call("engine_open_cockpit", { view: "process-instances", ...args })
    const { start } = opened.structuredContent as {
      start: { view: { section: string }; data: Data & { instances: Data[] } }
    }
    expect(start.view.section).toBe("process-instances")
    const screen = await call("engine_get_screen", {
      engine: ENGINE,
      screen: "instances",
      scope: "running",
      ...args,
    })
    const { data } = screen.structuredContent as {
      data: { rows: Data[]; counts: Data & { atLeast?: string[] }; next: string | null }
    }
    const capped = data.counts.atLeast?.includes("running") === true
    expect(start.data).toMatchObject({
      processDefinitionKey: "payment",
      totalCount: data.counts.running,
      allCount: data.counts.running,
      withIncidentCount: data.counts.withIncident,
      suspendedCount: null,
      next: data.next,
      engineId: ENGINE,
    })
    expect(start.data.instances.map(({ id }) => id)).toEqual(data.rows.map(({ id }) => id))
    expect(start.data.instances.length).toBe(50)
    const facts = JSON.parse(textOf(opened)) as Data
    expect(facts).toMatchObject({
      view: "process-instances",
      totalCount: data.counts.running,
      suspendedCount: null,
      returnedCount: 50,
    })
    expect(facts.totalCountAtLeast ?? false).toBe(capped)
    const later = await call("engine_process_instances_data", {
      engine: ENGINE,
      ...args,
      after: data.next,
    })
    expect(JSON.parse(textOf(later))).toMatchObject({ totalCount: null, suspendedCount: null })
  })

  it("opens a cause: its newest 1,000 listed, its count the contract's past them, a lower bound as one", async () => {
    const cause = { activityId: "charge", incidentType: "JOB_NO_RETRIES" }
    const opened = await call("engine_open_cockpit", { view: "cluster-detail", ...cause })
    const { start } = opened.structuredContent as {
      start: { view: { section: string }; data: Data }
    }
    expect(start.view.section).toBe("cluster-detail")
    expect(start.data).toMatchObject({
      ...cause,
      incidentCountAtLeast: true,
      scannedIncidentCount: 1_000,
      firstSeen: null,
      totalMatching: 1_000,
      engineId: ENGINE,
    })
    expect(start.data.incidentCount).toBeGreaterThanOrEqual(10_000)
    expect(start.data.processDefinitionKeys).toContain("payment")
    expect(JSON.parse(textOf(opened))).toMatchObject({
      view: "cluster-detail",
      incidentCount: start.data.incidentCount,
      incidentCountAtLeast: true,
    })
    const operations = sent.map(({ operation }) => operation)
    expect(operations).toContain("POST /v2/incidents/search")
  })

  it("opens an incident by its id at the instance that holds it, the incident in focus", async () => {
    const cause = await call("engine_open_cockpit", {
      view: "cluster-detail",
      activityId: "charge",
      incidentType: "JOB_NO_RETRIES",
    })
    const [row] = (
      cause.structuredContent as {
        start: { data: { incidents: Array<{ incidentId: string; processInstanceId: string }> } }
      }
    ).start.data.incidents
    const opened = await call("engine_open_cockpit", {
      view: "incident-detail",
      incidentId: row?.incidentId,
    })
    const { start } = opened.structuredContent as {
      start: { view: Data; data: Data }
    }
    expect(start.view).toEqual({
      section: "instance-detail",
      processInstanceId: row?.processInstanceId,
      incidentId: row?.incidentId,
    })
    expect(start.data).toMatchObject({ instance: { id: row?.processInstanceId }, engineId: ENGINE })
    expect(JSON.parse(textOf(opened))).toMatchObject({
      engine: ENGINE,
      view: "instance-detail",
      processInstanceId: row?.processInstanceId,
      incidentId: row?.incidentId,
    })
    expect(sent.map(({ operation }) => operation)).toContain("GET /v2/incidents/{key}")
    const refused = await server.client.callTool({
      name: "engine_open_cockpit",
      arguments: { view: "incident-detail", incidentId: "2251799813685382" },
    })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toMatch(/^\[UNKNOWN_INCIDENT\] Incident "2251799813685382" is not open/)
  })

  it("opens its jobs: those without retries first, each segment counted, a lower bound as one, by cursor", async () => {
    type Jobs = Data & { jobs: Array<{ id: string; retries: number }>; next: string | null }
    const opened = await call("engine_open_cockpit", { view: "jobs" })
    const { start } = opened.structuredContent as { start: { view: Data; data: Jobs } }
    expect(start.view).toEqual({ section: "jobs" })
    // Payment's outage leaves more than 10,000 jobs without retries: both counts are lower bounds.
    expect(start.data).toMatchObject({
      totalCount: 10_000,
      totalCountAtLeast: true,
      allCountAtLeast: true,
      failedCount: 10_000,
      failedCountAtLeast: true,
      engineId: ENGINE,
    })
    expect(start.data.jobs).toHaveLength(50)
    expect(start.data.jobs.every((job) => job.retries === 0)).toBe(true)
    expect(JSON.parse(textOf(opened))).toMatchObject({
      view: "jobs",
      totalCountAtLeast: true,
      failedCountAtLeast: true,
    })
    const later = JSON.parse(
      textOf(await call("engine_jobs_data", { engine: ENGINE, after: start.data.next })),
    ) as Jobs
    expect(later.jobs).toHaveLength(50)
    const ids = new Set(start.data.jobs.map(({ id }) => id))
    expect(later.jobs.some(({ id }) => ids.has(id))).toBe(false)
    expect(sent.map(({ operation }) => operation)).toContain("POST /v2/jobs/search")
  })
})
