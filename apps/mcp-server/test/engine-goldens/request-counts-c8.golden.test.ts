import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { NOW } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster, PART } from "./medium-c8-world.js"
import {
  type Counted,
  countedOf,
  expectAsGolden,
  holdCountGolden,
  readCountGolden,
  unanswered,
} from "./request-count-goldens.js"

/**
 * The request-count golden of Camunda 8 (#767, slice A2): how many requests each read of the
 * server sends a Camunda 8 cluster of the owner's medium size, per operation of the Orchestration
 * Cluster REST API, the counterpart of Camunda 7's (request-counts.golden.test.ts). Every tool and
 * feed a server of clusters alone lists on the full surface (admin, deployments allowed), which
 * the dialect-refusal suite classifies, is called once, each on a server booted for it alone
 * (`createApp`), so every floor, cache and token starts empty, against two loopback clusters
 * (medium-c8-world.ts, its laws in medium-c8-world.test.ts) behind the client credentials grant:
 * the default `prod-1` holds the medium engine's world (304 versions of 31 processes, 28,909
 * running instances, 212,003 ended, a cluster counting each to 10,000) and `payment`, whose
 * latest version runs 15,500 instances with 13,175 open incidents; `prod-2` holds fewer
 * processes, for the board. So these cap paths run: the capped running and with-incident counts,
 * answered exactly from the statistics, the ended count as a lower bound, and the incident counts
 * per process and per version as lower bounds. Two do not: a container's split past 10,000
 * incidents of its own (it sends what the uncapped split sends) and a page read past the 10,000th
 * row. A version's element statistics answer after the reads beside them, as a cluster's
 * aggregation does, so reads that race them count alike in every run. Each call's requests are
 * counted per engine and operation, the token endpoint's as `POST {token}`, under the goldens'
 * fixed clock and in UTC. A later page of a process's list is counted after its first page on the
 * same server, as the model pages it, so the floor of the process the list reads holds
 * (`AFTER_FIRST`). The world answers each read as asked or the call fails: a route it
 * lacks, a filter field, operator, order or page field it would not answer as asked, an answer of
 * 400 or more. The golden is one file, `__golden__/request-counts-c8.json`, held whole once every
 * call has run and written only by
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const GOLDEN = "request-counts-c8"

/** The clusters: each one's number of the medium engine's processes, and payment's outage. */
const SHAPES = {
  "prod-1": { keys: 30, outage: true },
  "prod-2": { keys: 12, outage: false },
} as const

const DEFAULT = "prod-1"
const cluster = new MediumCluster(SHAPES[DEFAULT])

/**
 * What the calls read on `prod-1`: process-28, which calls billing, in its 19 versions; on its
 * latest version the instance n=5 waits at callBilling on a billing instance whose charge failed
 * (the incident is billing's alone; the caller shows it); payment's latest version, the outage's.
 */
const PROCESS = "process-28"
const LATEST = cluster.versionsOf(PROCESS)[0]
const LATEST_KEY = cluster.definitionKeyOf(LATEST)
const CALLER = { version: LATEST, n: 5, ended: false }
const INSTANCE = cluster.keyOf(CALLER)
const INCIDENT = cluster.keyOf(cluster.calledBy(CALLER)!, PART.incident)
const OUTAGE_KEY = cluster.definitionKeyOf(cluster.versionsOf("payment")[0])

/**
 * The whole engine's incident list after its first page, by the cursor that page hands out, read
 * in beforeAll on a server of its own (`laterPageCursor`), so the counted call starts cold.
 */
const LATER_PAGE: Record<string, unknown> = { screen: "incidents" }

/**
 * A cause (#767 C7): the failed charges of every process, past 10,000 with payment's outage, so
 * its count is a lower bound; by the outage's message signature too, which no engine counts by.
 */
const CHARGES = { activityId: "charge", incidentType: "JOB_NO_RETRIES" }
const OUTAGE_SIGNATURE = "io.grpc.statusruntimeexception: unavailable: card gateway unreachable"

/** A process's instance list and its incident list, payment's, whose first pages each fill. */
const PROCESS_INSTANCES = { screen: "instances", processDefinitionKey: PROCESS, scope: "running" }
const PROCESS_INCIDENTS = { screen: "incidents", processDefinitionKey: "payment" }

/** A first page: the tool that reads it and its arguments. */
type FirstPage = readonly [tool: string, args: Record<string, unknown>]

/**
 * The later pages counted after their first page on the same server, as the model and the cockpit
 * page a list: each call by its name, the first page whose cursor it continues, read before the
 * count starts.
 */
const AFTER_FIRST: Readonly<Record<string, FirstPage>> = {
  "engine_get_screen:instances-process-later": ["engine_get_screen", PROCESS_INSTANCES],
  "engine_get_screen:incidents-process-later": ["engine_get_screen", PROCESS_INCIDENTS],
  // The cockpit's list of the process after its own first page.
  "engine_process_instances_data:process-later": [
    "engine_process_instances_data",
    { processDefinitionKey: PROCESS },
  ],
}

/** Each call by its name in the golden: the tool, a variant after a colon where it has more. */
const CALLS: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ["engine_activity_counts", { processDefinitionKey: PROCESS }],
  ["engine_activity_counts:outage", { processDefinitionKey: "payment" }],
  ["engine_activity_incidents_data", { processDefinitionKey: "payment", activityId: "charge" }],
  ["engine_board_data", { board: "fleet" }],
  ["engine_bpmn_xml_data", { processDefinitionId: LATEST_KEY }],
  ["engine_cluster_detail_data", CHARGES],
  ["engine_cluster_detail_data:signature", { ...CHARGES, messageSignature: OUTAGE_SIGNATURE }],
  ["engine_cockpit_overview_data", {}],
  ["engine_get_board", { board: "fleet" }],
  ["engine_get_process_definition_xml", { processDefinitionId: LATEST_KEY }],
  ["engine_get_screen", { screen: "engine" }],
  ["engine_get_screen:find", { screen: "find", text: `bk-${INSTANCE}` }],
  ["engine_get_screen:find:key", { screen: "find", text: INSTANCE }],
  ["engine_get_screen:incidents", { screen: "incidents" }],
  ["engine_get_screen:incidents-later", LATER_PAGE],
  ["engine_get_screen:incidents-process", PROCESS_INCIDENTS],
  ["engine_get_screen:incidents-process-later", PROCESS_INCIDENTS],
  ["engine_get_screen:incidents-version", { screen: "incidents", processDefinitionId: LATEST_KEY }],
  ["engine_get_screen:instance", { screen: "instance", processInstanceId: INSTANCE }],
  [
    "engine_get_screen:instances",
    { screen: "instances", processDefinitionId: LATEST_KEY, scope: "running" },
  ],
  ["engine_get_screen:instances-engine", { screen: "instances", scope: "running" }],
  ["engine_get_screen:instances-process", PROCESS_INSTANCES],
  ["engine_get_screen:instances-process-later", PROCESS_INSTANCES],
  ["engine_get_screen:process", { screen: "process", processDefinitionKey: PROCESS }],
  ["engine_get_screen:process:outage", { screen: "process", processDefinitionKey: "payment" }],
  ["engine_health_data", {}],
  ["engine_history_timeline_data", { processInstanceId: INSTANCE }],
  ["engine_incidents_data", {}],
  ["engine_instance_detail_data", { processInstanceId: INSTANCE }],
  ["engine_list_engines", {}],
  ["engine_open_cockpit", {}],
  ["engine_open_cockpit:board", { view: "board", board: "fleet" }],
  ["engine_open_cockpit:cluster-detail", { view: "cluster-detail", ...CHARGES }],
  ["engine_open_cockpit:history", { view: "history", processInstanceId: INSTANCE }],
  // A cluster's incident by its id opens at its instance (#767 C7): its read, then the instance's.
  ["engine_open_cockpit:incident", { view: "incident-detail", incidentId: INCIDENT }],
  ["engine_open_cockpit:incidents", { view: "incidents" }],
  ["engine_open_cockpit:instance", { view: "instance-detail", processInstanceId: INSTANCE }],
  ["engine_open_cockpit:instances", { view: "process-instances", processDefinitionKey: "payment" }],
  ["engine_open_cockpit:process", { view: "process-detail", processDefinitionKey: PROCESS }],
  [
    "engine_open_cockpit:process:outage",
    { view: "process-detail", processDefinitionKey: "payment" },
  ],
  ["engine_process_incidents_data", { processDefinitionKey: PROCESS }],
  ["engine_process_incidents_data:outage", { processDefinitionKey: "payment" }],
  ["engine_process_instances_data", {}],
  ["engine_process_instances_data:process", { processDefinitionKey: PROCESS }],
  ["engine_process_instances_data:process-later", { processDefinitionKey: PROCESS }],
  ["engine_process_stats", { processDefinitionKey: PROCESS, bucket: "day" }],
  ["engine_process_stats:outage", { processDefinitionKey: "payment", bucket: "hour" }],
  ["engine_screen_find_data", { text: `bk-${INSTANCE}` }],
  ["engine_screen_find_data:key", { text: INSTANCE }],
  ["engine_screen_incident_text_data", { incident: INCIDENT }],
  ["engine_screen_incidents_data", {}],
  ["engine_screen_instance_data", { instance: INSTANCE }],
  ["engine_screen_instances_data", { definitionId: LATEST_KEY, scope: "running" }],
  ["engine_screen_instances_data:outage", { definitionId: OUTAGE_KEY, scope: "withIncident" }],
  ["engine_screen_process_data", { process: PROCESS }],
  ["engine_screen_process_data:outage", { process: "payment" }],
  ["engine_screen_processes_data", {}],
  ["engine_screen_variable_names_data", { definitionId: LATEST_KEY }],
  ["engine_screen_verdict_data", {}],
  ["engine_status", {}],
  ["engine_status:keys", { processDefinitionKeyIn: [PROCESS, "payment"] }],
]

const counter = (title: string, filter: Record<string, unknown>) => ({
  widget: "counter",
  props: { title, filter },
})

/** The board both clusters show: counters, the incident summary and list, a diagram, a list. */
const BOARD = {
  schemaVersion: 1,
  title: "Fleet",
  engines: Object.keys(SHAPES),
  rows: [
    {
      row: [
        counter("In review", { process: "process-04", activeElement: "review" }),
        counter("With incident", { process: "process-04", withIncident: true }),
        counter("Payments failed", { process: "payment", withIncident: true }),
        { widget: "incidentSummary", props: { groupBy: "process" } },
      ],
    },
    {
      row: [
        { widget: "processDiagram", props: { process: "process-04", engines: [DEFAULT] } },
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

/** The token endpoint's operation: the client credentials grant, one per connection's token. */
const TOKEN = "POST {token}"

const UNANSWERED = "extend medium-c8-routes.ts so the cluster answers it as asked"

const textOf = (result: unknown) =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text)
    .join("")

const sent: ClusterOperation[] = []
let clusters: Record<string, FakeC8Cluster>
let boards: string

/** Every request since the last reset: the clusters' as recorded, then each token request. */
function requests(): ClusterOperation[] {
  const tokens = Object.entries(clusters).flatMap(([engine, { tokenEndpoint }]) =>
    tokenEndpoint.requests.map(() => ({ engine, operation: TOKEN, status: 200, unread: [] })),
  )
  return [...sent, ...tokens]
}

function reset(): void {
  sent.length = 0
  for (const { cluster: server, tokenEndpoint } of Object.values(clusters)) {
    server.requests.length = 0
    tokenEndpoint.requests.length = 0
  }
}

const secretOf = (engine: string) => `ENGINE_SECRET_${engine.replace("-", "_").toUpperCase()}`

/**
 * The server over both clusters, `prod-1` the default, with the board, on the full surface (admin,
 * deployments allowed): a Camunda 8 read of the admin toolset alone is listed, so it is called.
 */
const boot = () =>
  bootServer({
    env: {
      MCP_ACTIVE_MODULES: "engine:admin",
      ENGINE_ALLOW_DEPLOYMENTS: "true",
      ENGINE_BASE_URL: undefined,
      ENGINES_JSON: JSON.stringify({
        profiles: Object.fromEntries(
          Object.entries(clusters).map(([id, fake]) => [id, fake.profile(secretOf(id))]),
        ),
      }),
      ...Object.fromEntries(Object.keys(SHAPES).map((id) => [secretOf(id), `secret-of-${id}`])),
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

/** The cursor the first page `tool` reads with `args` hands out on `server`: a screen's or a feed's. */
async function nextOf(server: BootedServer, [tool, args]: FirstPage): Promise<string> {
  const result = await server.client.callTool({ name: tool, arguments: args })
  const answer = JSON.parse(textOf(result)) as {
    next?: string | null
    data?: { next: string | null }
  }
  const next = answer.data?.next ?? answer.next ?? null
  if (next === null)
    throw new Error(`The first page of ${tool} ${JSON.stringify(args)} is its last.`)
  return next
}

/** The cursor the whole engine's first page of incidents hands out, read on a server of its own. */
async function laterPageCursor(): Promise<string> {
  const server = await boot()
  try {
    return await nextOf(server, ["engine_get_screen", { screen: "incidents" }])
  } finally {
    await server.close()
  }
}

const golden = readCountGolden(GOLDEN)
const measured: { calls: Record<string, Counted> } = { calls: {} }

const ABOUT =
  "Requests per call and operation against the medium Camunda 8 clusters of " +
  "test/engine-goldens/medium-c8-world.ts; written by golden:update only."

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  boards = fs.mkdtempSync(path.join(os.tmpdir(), "request-counts-c8-"))
  fs.writeFileSync(path.join(boards, "fleet.board.json"), JSON.stringify(BOARD))
  const started = await Promise.all(
    Object.entries(SHAPES).map(async ([id, shape]) => {
      const world = id === DEFAULT ? cluster : new MediumCluster(shape)
      return [id, await startC8Cluster(clusterAnswer(world, id, sent))] as const
    }),
  )
  clusters = Object.fromEntries(started)
  LATER_PAGE.after = await laterPageCursor()
})

afterAll(async () => {
  await Promise.all(Object.values(clusters ?? {}).map((fake) => fake.close()))
  fs.rmSync(boards, { recursive: true, force: true })
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("the requests each read sends a medium Camunda 8 cluster", () => {
  afterAll(() => {
    holdCountGolden({ name: GOLDEN, about: ABOUT, calls: CALLS.map(([name]) => name) }, measured)
  })

  it("calls every tool and feed a server of clusters lists", async () => {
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
      reset()
      await callOk(server, name.split(":")[0], { ...args, ...after })
    } finally {
      await server.close()
    }
    expect(unanswered(requests()), UNANSWERED).toEqual([])
    const counted = countedOf(requests())
    measured.calls[name] = counted
    expectAsGolden(name, counted, golden.calls[name])
  })
})
