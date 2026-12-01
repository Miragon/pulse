import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "./engine-goldens/fake-c8-cluster.js"
import { NOW } from "./engine-goldens/goldens.js"
import { type ClusterOperation, clusterAnswer } from "./engine-goldens/medium-c8-routes.js"
import { MediumCluster } from "./engine-goldens/medium-c8-world.js"

/**
 * The chat's cockpit on a Camunda 8 cluster (#767, slices C2 to C5), over the real boot with a
 * camunda8 profile of the client credentials grant against a loopback cluster of the medium world
 * (four of its processes, payment's outage past 10,000 incidents) and its token endpoint: a server
 * of the cluster alone opens its overview by default, its incidents, a process, its instance list,
 * an instance and its history, through the cluster's search API. The overview's processes are the
 * web app's engine screen's (D2), its verdict and its total the ones `engine_status` judges, the
 * incidents' cards the model's incident list's, a process's running instances its process screen's
 * and its counts per element `engine_activity_counts`', the instance list's rows and counts the
 * model's process list's, each lower bound said as one; an instance and its history are the
 * model's instance screen's: its root incidents, its path counted whole. What every other view of
 * the cockpit does with such an engine, dialect-refusal.e2e.test.ts holds.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

type Data = Record<string, unknown>

describe("the cockpit's overview, incidents, process, instances and instance on a Camunda 8 cluster", () => {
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
    expect(rows.every(({ failedJobs }) => failedJobs === null)).toBe(true)
    const triage = JSON.parse(textOf(status)) as Data
    const { health } = start.data
    expect(health.status).toBe(triage.status)
    expect(health.summary).toMatchObject({ totalIncidents: triage.rootIncidentsTotal })
    expect(JSON.parse(textOf(opened))).toMatchObject({
      engine: ENGINE,
      view: "overview",
      status: triage.status,
      openRootIncidents: triage.rootIncidentsTotal,
      openRootIncidentsAtLeast: triage.rootIncidentsAtLeast,
      totalFailedJobs: null,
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
    const [screen, counts] = await Promise.all([
      call("engine_screen_process_data", { engine: ENGINE, process: "payment" }),
      call("engine_activity_counts", { engine: ENGINE, processDefinitionKey: "payment" }),
    ])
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
      failedJobs: null,
      activities: null,
      engineId: ENGINE,
    })
    expect(data.incidentCount).toBeGreaterThanOrEqual(10_000)
    const rows = (data.elements as { activities: Data[] }).activities
    expect(rows.map(({ activityId, running }) => [activityId, running])).toEqual(
      activities.map(({ activityId, running }) => [activityId, running]),
    )
    expect(JSON.parse(textOf(opened))).toMatchObject({
      view: "process-detail",
      rootIncidentCount: data.incidentCount,
      rootIncidentCountAtLeast: true,
      failedJobs: null,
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
})
