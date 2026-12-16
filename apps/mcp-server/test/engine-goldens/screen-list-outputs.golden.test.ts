import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { instanceIdOf, MediumWorld } from "./medium-world.js"

/**
 * Output goldens of the model's lists as screens (#767, slices A3 and A4; #841, slices M5, M6 and
 * U6): what the model, and a Claude artifact, reads of `engine_get_screen` with the kinds
 * `instances`, `find`, `incidents`, `jobs` and `tasks`, byte for byte, through the real app
 * (`createApp`) on the medium engine of the request-count golden (medium-world.ts) under the
 * goldens' fixed clock and in UTC: one version's instances with an incident (the list names its
 * version), the whole engine's instances with an exact business key (each row names its version),
 * what the search finds by that key, the whole engine's open root incidents beside the processes
 * that hold them, and one version's, a process's narrowed to an element and a type, the whole
 * engine's jobs without retries, a process's open jobs across its versions and one version's, a
 * process's jobs without retries at an element and those of one instance (#941), the whole
 * engine's open user tasks, a process's at its review, one version's there and those of one
 * instance. The form is one format for every dialect (`ScreenFormat`), held to it on recorded
 * engines of both (engine-connector's screens.lists.numbers.test.ts,
 * screens.incidents.numbers.test.ts, the incident filters', the job list's and the task list's
 * numbers tests), so scripts/artifact-tools.test.mjs holds an artifact's recorded answer of each
 * kind to its goldens by shape (`engine_get_screen-<kind>`). Each is its feed's payload or, for a
 * process's list, which no feed reads, the form its builder gives.
 * Intended change: `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
/** process-01 to process-04, the fourth in three versions, calling billing. */
const world = new MediumWorld({ keys: 4 })
const [LATEST, SECOND] = world.versionsOf("process-04")
/** The instance n=6 of process-04's latest version, whose own charge failed: its business key. */
const BUSINESS_KEY = `bk-${instanceIdOf(LATEST ?? expect.fail("no version"), 6)}`

let engines: MediumEngines
let server: BootedServer

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
  engines = await startMediumEngines({ [ENGINE]: mediumRoutes(world) })
  server = await bootServer({
    env: {
      ENGINES_JSON: JSON.stringify({
        profiles: { [ENGINE]: { url: engines.urlOf(ENGINE), flavor: "cibseven" } },
      }),
    },
  })
})

afterAll(async () => {
  await server?.close()
  await engines?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const textOf = (result: { content?: unknown }) =>
  (result.content as Array<{ text: string }>)[0]?.text ?? "null"

/** The tool's result as the golden pins it, with the operations the engine saw for it. */
async function goldenOf(args: Record<string, unknown>) {
  engines.reset()
  const result = await server.client.callTool({ name: "engine_get_screen", arguments: args })
  expect(result.isError, textOf(result)).not.toBe(true)
  return {
    golden: {
      tool: "engine_get_screen",
      arguments: args,
      result: modelResult(result),
      sent: engines.sent.map(({ operation }) => operation).sort(),
    },
    data: (JSON.parse(textOf(result)) as { data: unknown }).data,
  }
}

/** A feed's payload, as the web app reads it. */
async function feed(name: string, args: Record<string, unknown>): Promise<unknown> {
  return JSON.parse(textOf(await server.client.callTool({ name, arguments: args })))
}

describe("the model-facing results of the lists as screens", () => {
  it("engine_get_screen of a version's instances with an incident, the instance list feed's", async () => {
    const definitionId = SECOND?.id ?? expect.fail("no second version")
    const args = { screen: "instances", processDefinitionId: definitionId, scope: "withIncident" }
    const { golden, data } = await goldenOf(args)
    assertGolden("engine_get_screen-instances", withoutPorts(golden), OUTPUT_DIR)
    const payload = await feed("engine_screen_instances_data", {
      definitionId,
      scope: "withIncident",
    })
    expect(data).toEqual(payload)
  })

  it("engine_get_screen of the whole engine's instances with a business key, each row its version", async () => {
    const args = { screen: "instances", scope: "all", businessKey: BUSINESS_KEY }
    const { golden, data } = await goldenOf(args)
    assertGolden("engine_get_screen-instances-engine", withoutPorts(golden), OUTPUT_DIR)
    expect(data).not.toHaveProperty("definitionId")
    expect(data).toMatchObject({ rows: [{ definition: { id: LATEST?.id } }] })
  })

  it("engine_get_screen of what the search finds by that business key, the search feed's", async () => {
    const { golden, data } = await goldenOf({ screen: "find", text: BUSINESS_KEY })
    assertGolden("engine_get_screen-find", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toEqual(await feed("engine_screen_find_data", { text: BUSINESS_KEY }))
  })

  it("engine_get_screen of the whole engine's open root incidents, the incident list feed's", async () => {
    const { golden, data } = await goldenOf({ screen: "incidents" })
    assertGolden("engine_get_screen-incidents", withoutPorts(golden), OUTPUT_DIR)
    expect(data).not.toHaveProperty("definitionId")
    expect(data).toEqual(await feed("engine_screen_incidents_data", {}))
  })

  it("engine_get_screen of a version's open root incidents, without the processes", async () => {
    const definitionId = SECOND?.id ?? expect.fail("no second version")
    const args = { screen: "incidents", processDefinitionId: definitionId }
    const { golden, data } = await goldenOf(args)
    assertGolden("engine_get_screen-incidents-version", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({ definitionId, processes: null, totals: null })
  })

  it("engine_get_screen of the whole engine's jobs without retries, the job list feed's", async () => {
    const { golden, data } = await goldenOf({ screen: "jobs", failedOnly: true })
    assertGolden("engine_get_screen-jobs", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({ scope: {}, segment: "withoutRetries" })
    expect(data).toEqual(await feed("engine_screen_jobs_data", { failedOnly: true }))
  })

  it("engine_get_screen of a process's open jobs across its versions, and of a version's", async () => {
    const process = await goldenOf({ screen: "jobs", processDefinitionKey: "process-04" })
    assertGolden("engine_get_screen-jobs-process", withoutPorts(process.golden), OUTPUT_DIR)
    expect(process.data).toMatchObject({
      scope: { bpmnProcessId: "process-04", tenantId: null },
      segment: "all",
    })
    const definitionId = SECOND?.id ?? expect.fail("no second version")
    const version = await goldenOf({ screen: "jobs", processDefinitionId: definitionId })
    assertGolden("engine_get_screen-jobs-version", withoutPorts(version.golden), OUTPUT_DIR)
    expect(version.data).toMatchObject({ scope: { definitionId } })
  })

  it("engine_get_screen of a process's jobs without retries at its charge, and of one instance", async () => {
    const args = {
      screen: "jobs",
      processDefinitionKey: "process-04",
      activityId: "charge",
      failedOnly: true,
    }
    const element = await goldenOf(args)
    assertGolden("engine_get_screen-jobs-element", withoutPorts(element.golden), OUTPUT_DIR)
    const scope = { bpmnProcessId: "process-04", tenantId: null, elementId: "charge" }
    expect(element.data).toMatchObject({ scope, segment: "withoutRetries" })
    const [first] = (element.data as { rows: { instanceId: string }[] }).rows
    const instance = await goldenOf({ screen: "jobs", processInstanceId: first?.instanceId })
    assertGolden("engine_get_screen-jobs-instance", withoutPorts(instance.golden), OUTPUT_DIR)
    expect(instance.data).toMatchObject({
      scope: { instanceId: first?.instanceId },
      counts: { all: 1, withoutRetries: 1 },
      rows: [first],
    })
    const payload = await feed("engine_screen_jobs_data", { instance: first?.instanceId })
    expect(instance.data).toEqual(payload)
  })

  it("engine_get_screen of a process's incidents at an element by a type, without the processes", async () => {
    const args = {
      screen: "incidents",
      processDefinitionKey: "process-04",
      activityId: "charge",
      incidentType: "failedJob",
    }
    const { golden, data } = await goldenOf(args)
    assertGolden("engine_get_screen-incidents-filtered", withoutPorts(golden), OUTPUT_DIR)
    const { rows } = data as { rows: { elementId: string; type: string }[] }
    expect(data).toMatchObject({ process: { bpmnProcessId: "process-04" }, processes: null })
    expect(rows.length).toBeGreaterThan(0)
    expect(new Set(rows.map(({ elementId, type }) => `${elementId}/${type}`))).toEqual(
      new Set(["charge/failedJob"]),
    )
  })

  it("engine_get_screen of the whole engine's open user tasks, the task list feed's", async () => {
    const { golden, data } = await goldenOf({ screen: "tasks" })
    assertGolden("engine_get_screen-tasks", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({ scope: {}, next: "50" })
    expect(data).toEqual(await feed("engine_screen_tasks_data", {}))
  })

  it("engine_get_screen of a process's open tasks at its review, and of one instance", async () => {
    const args = { screen: "tasks", processDefinitionKey: "process-04", activityId: "review" }
    const process = await goldenOf(args)
    assertGolden("engine_get_screen-tasks-process", withoutPorts(process.golden), OUTPUT_DIR)
    const scope = { bpmnProcessId: "process-04", tenantId: null, elementId: "review" }
    expect(process.data).toMatchObject({ scope })
    const [first] = (process.data as { rows: { instanceId: string }[] }).rows
    const instance = await goldenOf({ screen: "tasks", processInstanceId: first?.instanceId })
    assertGolden("engine_get_screen-tasks-instance", withoutPorts(instance.golden), OUTPUT_DIR)
    expect(instance.data).toMatchObject({ totals: { openTasks: 1 }, rows: [first] })
  })

  it("engine_get_screen of a version's open tasks at its review, the task list feed's", async () => {
    const definitionId = SECOND?.id ?? expect.fail("no second version")
    const args = { screen: "tasks", processDefinitionId: definitionId, activityId: "review" }
    const { golden, data } = await goldenOf(args)
    assertGolden("engine_get_screen-tasks-version", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({ scope: { definitionId, elementId: "review" } })
    const { rows } = data as { rows: { definition: { id: string }; elementId: string }[] }
    expect(rows.length).toBeGreaterThan(0)
    expect(new Set(rows.map((row) => `${row.definition.id}/${row.elementId}`))).toEqual(
      new Set([`${definitionId}/review`]),
    )
    const payload = await feed("engine_screen_tasks_data", { definitionId, element: "review" })
    expect(data).toEqual(payload)
  })
})
