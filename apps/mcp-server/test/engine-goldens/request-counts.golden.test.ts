import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { NOW } from "./goldens.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { instanceIdOf, MediumWorld } from "./medium-world.js"
import {
  type Counted,
  countedOf,
  expectAsGolden,
  holdCountGolden,
  readCountGolden,
  unanswered,
} from "./request-count-goldens.js"
import { C7_CAUSE_AFTER_FIRST, C7_CAUSE_CALLS } from "./request-counts-causes.js"
import {
  C7_INCIDENT_FILTER_AFTER_FIRST,
  C7_INCIDENT_FILTER_CALLS,
} from "./request-counts-incident-filters.js"

/**
 * The request-count golden (#691, T-request-golden): how many requests each read of the server
 * sends an engine of the size the reads must hold up on, per operation of the REST API. Every read
 * tool of the default toolset (the read-only floor, whose reads the operations toolset shares),
 * every `*_data` feed of the cockpit and the web app's screens and a board is called once, each on
 * a server booted for it alone (`createApp`), so every floor and cache starts empty, against the
 * medium engines (medium-world.ts, its laws in medium-world.test.ts): five of them, the default
 * `prod-1` with 304 versions of 31 processes, 28,909 running instances, 3,344 open root incidents
 * (3,492 with the copies call activities hold) and 212,003 ended instances, the others with fewer
 * processes, for the board and the fleet. The fleet is the cockpit landscape's reads, each
 * engine's overview, job backlog and health, in one server, as one view reads them, so a floor the
 * three share shows. A later page of a process's list is counted after its first page on the same
 * server, as the model pages it, so the floor of the process the list reads holds (`AFTER_FIRST`).
 * Under the goldens' fixed clock and in UTC, so no count depends on when it
 * runs. The world answers each read as asked or the call fails: a route it lacks, a parameter it
 * would ignore (an order too, since a capped page's rows depend on it) and an answer of 400 or
 * more where the call is not meant to read a missing object. The golden is one file,
 * `__golden__/request-counts.json`, written only by
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`: a change that
 * sends more requests (or fewer) fails here, naming the call, the engine, the operation and both
 * numbers, until the golden is updated and its diff justified in the pull request.
 */

const GOLDEN = "request-counts"

/** The engines: each one's number of processes besides billing. */
const SHAPES: Readonly<Record<string, number>> = {
  "prod-1": 30,
  "prod-2": 24,
  "prod-3": 18,
  "prod-4": 12,
  "prod-5": 6,
}

const DEFAULT = "prod-1"
const world = new MediumWorld({ keys: SHAPES[DEFAULT] })

/**
 * What the calls read on `prod-1`: process-28, which calls billing, in its 19 versions; on its
 * latest version the instance n=5 waits at callBilling on a billing instance whose charge failed
 * (so it holds a copy of that root incident), n=6 has its own charge failed, n=0 waits at review.
 */
const PROCESS = "process-28"
const LATEST = world.versionsOf(PROCESS)[0]
const INSTANCE = instanceIdOf(LATEST, 5)
const FAILED = instanceIdOf(LATEST, 6)
const CALLED = instanceIdOf(world.billing, world.calledBy(LATEST, 5))
const REVIEW = instanceIdOf(LATEST, 0)

/** A process's instance list and its incident list across its versions, without a tenant. */
const PROCESS_INSTANCES = { screen: "instances", processDefinitionKey: PROCESS, scope: "running" }
const PROCESS_INCIDENTS = { screen: "incidents", processDefinitionKey: PROCESS }
/** The jobs without retries of the whole engine and of a process across its versions. */
const JOBS = { screen: "jobs", failedOnly: true }
const PROCESS_JOBS = { ...JOBS, processDefinitionKey: PROCESS }
/** The open user tasks of the whole engine (#841 U6). */
const TASKS = { screen: "tasks" }

/**
 * The later pages counted after their first page on the same server, as the model pages a list:
 * each call by its name, the first page whose cursor it continues, read before the count starts.
 */
const AFTER_FIRST: Readonly<Record<string, Record<string, unknown>>> = {
  "engine_get_screen:instances-process-later": PROCESS_INSTANCES,
  "engine_get_screen:incidents-process-later": PROCESS_INCIDENTS,
  "engine_get_screen:jobs-later": JOBS,
  ...C7_INCIDENT_FILTER_AFTER_FIRST,
  "engine_get_screen:tasks-later": TASKS,
  ...C7_CAUSE_AFTER_FIRST,
}

/** Each call by its name in the golden: the tool, a variant after a colon where it has more. */
const CALLS: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ["engine_activity_counts", { processDefinitionKey: PROCESS }],
  ["engine_activity_incidents_data", { processDefinitionKey: PROCESS, activityId: "charge" }],
  ["engine_activity_statistics_data", { processDefinitionKey: PROCESS, source: "runtime" }],
  ["engine_activity_statistics_data:history", { processDefinitionKey: PROCESS, source: "history" }],
  ["engine_board_data", { board: "fleet" }],
  ["engine_bpmn_xml_data", { processDefinitionId: LATEST.id }],
  ["engine_cluster_detail_data", { activityId: "charge", incidentType: "failedJob" }],
  ["engine_cockpit_overview_data", {}],
  ["engine_format_incident_issue", { incidentId: `inc-${FAILED}` }],
  ["engine_get_board", { board: "fleet" }],
  ["engine_get_deployment", { deploymentId: LATEST.deploymentId }],
  ["engine_get_job_stacktrace", { jobId: `job-${FAILED}` }],
  ["engine_get_process_definition_xml", { processDefinitionId: LATEST.id }],
  ["engine_get_process_instance_variables", { processInstanceId: INSTANCE }],
  ["engine_get_screen", { screen: "engine" }],
  ["engine_get_screen:process", { screen: "process", processDefinitionKey: PROCESS }],
  ["engine_get_screen:instance", { screen: "instance", processInstanceId: INSTANCE }],
  [
    "engine_get_screen:instances",
    { screen: "instances", processDefinitionId: LATEST.id, scope: "running" },
  ],
  ["engine_get_screen:instances-engine", { screen: "instances", scope: "running" }],
  ["engine_get_screen:instances-process", PROCESS_INSTANCES],
  ["engine_get_screen:instances-process-later", PROCESS_INSTANCES],
  ["engine_get_screen:find", { screen: "find", text: `bk-${INSTANCE}` }],
  ["engine_get_screen:incidents", { screen: "incidents" }],
  ["engine_get_screen:incidents-version", { screen: "incidents", processDefinitionId: LATEST.id }],
  ["engine_get_screen:incidents-process", PROCESS_INCIDENTS],
  ["engine_get_screen:incidents-process-later", PROCESS_INCIDENTS],
  ["engine_get_screen:jobs", JOBS],
  ["engine_get_screen:jobs-later", JOBS],
  ["engine_get_screen:jobs-process", PROCESS_JOBS],
  ["engine_get_screen:jobs-version", { screen: "jobs", processDefinitionId: LATEST.id }],
  // The incident list narrowed by its filters, and its feed alike (#841 M5).
  ...C7_INCIDENT_FILTER_CALLS,
  // Open user tasks (#841 U6): the engine's, a later page, a process's, a version's at its review,
  // the review alone (its tasks walked) and the instance n=0, which waits there.
  ["engine_get_screen:tasks", TASKS],
  ["engine_get_screen:tasks-later", TASKS],
  ["engine_get_screen:tasks-process", { ...TASKS, processDefinitionKey: PROCESS }],
  [
    "engine_get_screen:tasks-version",
    { ...TASKS, processDefinitionId: LATEST.id, activityId: "review" },
  ],
  ["engine_get_screen:tasks-element", { ...TASKS, activityId: "review" }],
  ["engine_get_screen:tasks-instance", { ...TASKS, processInstanceId: REVIEW }],
  // Open root incidents by process and cause (#671 S5), a cause's, its later page and the feed.
  ...C7_CAUSE_CALLS,
  ["engine_get_task", { taskId: `task-${REVIEW}` }],
  ["engine_get_task_form", { taskId: `task-${REVIEW}` }],
  ["engine_get_task_variables", { taskId: `task-${REVIEW}` }],
  ["engine_health_data", {}],
  ["engine_history_timeline_data", { processInstanceId: INSTANCE }],
  ["engine_incident_detail_data", { incidentId: `inc-${FAILED}` }],
  ["engine_incidents_data", {}],
  ["engine_inspect_process_instance", { processInstanceId: INSTANCE }],
  ["engine_instance_detail_data", { processInstanceId: INSTANCE }],
  ["engine_job_backlog_data", {}],
  ["engine_jobs_data", {}],
  ["engine_list_deployments", {}],
  ["engine_list_engines", {}],
  ["engine_list_external_tasks", {}],
  ["engine_list_incidents", {}],
  ["engine_list_jobs", {}],
  ["engine_list_process_definitions", {}],
  ["engine_list_process_instances", {}],
  ["engine_list_tasks", {}],
  ["engine_open_cockpit", {}],
  ["engine_process_incidents_data", { processDefinitionKey: PROCESS }],
  ["engine_process_instances_data", { processDefinitionKey: PROCESS }],
  ["engine_process_stats", { processDefinitionKey: PROCESS, bucket: "day" }],
  ["engine_query_historic_activity_instances", {}],
  ["engine_query_historic_incidents", {}],
  ["engine_query_historic_process_instances", {}],
  ["engine_query_historic_task_instances", {}],
  ["engine_query_historic_variable_instances", {}],
  ["engine_screen_find_data", { text: `bk-${INSTANCE}` }],
  ["engine_screen_incident_text_data", { incident: `inc-${CALLED}` }],
  ["engine_screen_incidents_data", {}],
  ["engine_screen_jobs_data", { failedOnly: true }],
  ["engine_screen_tasks_data", {}],
  ["engine_screen_instance_data", { instance: INSTANCE }],
  ["engine_screen_instances_data", { definitionId: LATEST.id, scope: "running" }],
  ["engine_screen_process_data", { process: PROCESS }],
  ["engine_screen_processes_data", {}],
  ["engine_screen_variable_names_data", { definitionId: LATEST.id }],
  ["engine_screen_verdict_data", {}],
  ["engine_status", {}],
  ["engine_widget_actions_data", {}],
]

/** The feeds the cockpit's fleet landscape reads for each engine, in one view. */
const FLEET = ["engine_cockpit_overview_data", "engine_job_backlog_data", "engine_health_data"]

/** The board every engine shows: counters, the incident summary and list, a diagram, a list. */
const BOARD = {
  schemaVersion: 1,
  title: "Fleet",
  engines: Object.keys(SHAPES),
  rows: [
    {
      row: [
        {
          widget: "counter",
          props: { title: "In review", filter: { process: "process-04", activeElement: "review" } },
        },
        {
          widget: "counter",
          props: { title: "With incident", filter: { process: "process-04", withIncident: true } },
        },
        { widget: "incidentSummary", props: { groupBy: "process" } },
      ],
    },
    {
      row: [
        { widget: "processDiagram", props: { process: "process-04" } },
        { widget: "incidentList", props: { process: "process-04" } },
      ],
    },
    {
      row: [
        {
          widget: "instanceList",
          props: { title: "In review", filter: { process: "process-04", activeElement: "review" } },
        },
      ],
    },
  ],
}

/**
 * The operations by which a call is meant to read an object the engine does not hold, so their
 * answer of 404 is the one it reads: none today. Every other answer of 400 or more fails the call.
 */
const MEANT_MISSING: Readonly<Record<string, readonly string[]>> = {}

const UNANSWERED =
  "extend medium-routes.ts so the world answers it, or name the 404 in MEANT_MISSING"

const textOf = (result: unknown) =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text)
    .join("")

let engines: MediumEngines
let boards: string

/** The server over the five engines, `prod-1` the default, with the board. */
const boot = () =>
  bootServer({
    env: {
      ENGINES_JSON: JSON.stringify({
        profiles: Object.fromEntries(
          Object.keys(SHAPES).map((id) => [id, { url: engines.urlOf(id), flavor: "cibseven" }]),
        ),
      }),
      ENGINE_DEFAULT: DEFAULT,
      ENGINE_BOARDS_DIR: boards,
      // Every boot's, since closing one restores the env.
      TZ: "UTC",
    },
  })

/** Calls `tool` on `server`; a failed call fails the test. */
async function callOk(server: BootedServer, tool: string, args: Record<string, unknown>) {
  const result = await server.client.callTool({ name: tool, arguments: args })
  expect(result.isError, `${tool} failed: ${textOf(result)}`).not.toBe(true)
}

/** The cursor the first page of `args` hands out on `server`: a list's, or a cause's rows'. */
async function nextOf(server: BootedServer, args: Record<string, unknown>): Promise<string> {
  const result = await server.client.callTool({ name: "engine_get_screen", arguments: args })
  const { data } = JSON.parse(textOf(result)) as {
    data: { next?: string | null; cause?: { next: string | null } }
  }
  const next = data.cause?.next ?? data.next ?? null
  if (next === null) throw new Error(`The first page of ${JSON.stringify(args)} is its last.`)
  return next
}

const golden = readCountGolden(GOLDEN)

const measured: { calls: Record<string, Counted>; fleet?: Counted } = { calls: {} }

const ABOUT =
  "Engine requests per call and operation against the medium engines of " +
  "test/engine-goldens/medium-world.ts; written by golden:update only."

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  boards = fs.mkdtempSync(path.join(os.tmpdir(), "request-counts-"))
  fs.writeFileSync(path.join(boards, "fleet.board.json"), JSON.stringify(BOARD))
  engines = await startMediumEngines(
    Object.fromEntries(
      Object.entries(SHAPES).map(([id, keys]) => [id, mediumRoutes(new MediumWorld({ keys }))]),
    ),
  )
})

afterAll(async () => {
  await engines?.close()
  fs.rmSync(boards, { recursive: true, force: true })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("the requests each read sends a medium engine", () => {
  afterAll(() => {
    const calls = CALLS.map(([name]) => name)
    holdCountGolden({ name: GOLDEN, about: ABOUT, calls, fleet: true }, measured)
  })

  it("calls every read tool and feed of the default toolset", async () => {
    const server = await boot()
    try {
      const { tools } = await server.client.listTools()
      const called = new Set(CALLS.map(([name]) => name.split(":")[0]))
      expect(tools.map(({ name }) => name).sort()).toEqual([...called].sort())
    } finally {
      await server.close()
    }
  })

  it.each(CALLS)("%s", async (name, args) => {
    const server = await boot()
    try {
      const first = AFTER_FIRST[name]
      const after = first === undefined ? {} : { after: await nextOf(server, first) }
      engines.reset()
      await callOk(server, name.split(":")[0], { ...args, ...after })
    } finally {
      await server.close()
    }
    expect(unanswered(engines.sent, MEANT_MISSING[name]), UNANSWERED).toEqual([])
    const counted = countedOf(engines.sent)
    measured.calls[name] = counted
    expectAsGolden(name, counted, golden.calls[name])
  })

  it("the fleet: each engine's overview, job backlog and health in one view", async () => {
    const server = await boot()
    try {
      engines.reset()
      for (const engine of Object.keys(SHAPES)) {
        for (const feed of FLEET) await callOk(server, feed, { engine })
      }
    } finally {
      await server.close()
    }
    expect(unanswered(engines.sent), UNANSWERED).toEqual([])
    measured.fleet = countedOf(engines.sent)
    expectAsGolden("the fleet", measured.fleet, golden.fleet)
  })
})
