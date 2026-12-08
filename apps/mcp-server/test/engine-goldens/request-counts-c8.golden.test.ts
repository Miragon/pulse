import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { NOW } from "./goldens.js"
import { type ClusterOperation, clusterAnswer, clusterOperations } from "./medium-c8-routes.js"
import { TENANTS } from "./medium-c8-processes.js"
import { MediumCluster, PART } from "./medium-c8-world.js"
import { CAPS, capsOf } from "./request-counts-c8-caps.js"
import { JOB_AFTER_FIRST, JOB_CALLS } from "./request-counts-c8-jobs.js"
import { TASK_AFTER_FIRST, taskCalls } from "./request-counts-c8-tasks.js"
import { C8_CAUSE_AFTER_FIRST, C8_CAUSE_CALLS } from "./request-counts-causes.js"
import {
  C8_INCIDENT_FILTER_AFTER_FIRST,
  C8_INCIDENT_FILTER_CALLS,
} from "./request-counts-incident-filters.js"
import {
  type Counted,
  countedOf,
  expectAsGolden,
  holdCountGolden,
  readCountGolden,
  unanswered,
  unreached,
} from "./request-count-goldens.js"

/**
 * The request-count golden of Camunda 8 (#767, slice A2 and its follow-up): how many requests each
 * read of the server sends a Camunda 8 cluster of the owner's medium size, per operation of the
 * Orchestration Cluster REST API, the counterpart of Camunda 7's (request-counts.golden.test.ts).
 * Every tool and feed a server of clusters alone lists on the full surface (admin, deployments
 * allowed), which the dialect-refusal suite classifies, is called once, each on a server booted for
 * it alone (`createApp`), so every floor, cache and token starts empty, against three loopback
 * clusters (medium-c8-world.ts, its laws in medium-c8-world.test.ts and
 * medium-c8-world.caps.test.ts) behind the client credentials grant: the default `prod-1` holds the
 * medium engine's world (304 versions of 31 processes, 28,909 running instances, 212,003 ended, a
 * cluster counting each to 10,000) and `payment`, whose latest version runs 15,500 instances with
 * 13,175 open incidents; `prod-2` holds fewer processes, for the board; `prod-3` holds the medium
 * engine's world with `shipping` in the tenants eu and us, the settlement run and `refund`, whose
 * latest version was deleted (medium-c8-processes.ts, medium-c8-settlement.ts), read by the calls
 * past every cap and by each tool and feed that takes a tenant, once with one. So every cap path
 * runs: the capped running and with-incident counts, answered exactly from the statistics; the
 * ended count and the incident counts per process and per version as lower bounds; a container past
 * 10,000 incidents of its own left undivided; a cause whose last hour its scan does not reach,
 * counted by when its incidents rose; an instance whose steps, active element instances, jobs,
 * incidents and variables pass what c8-core reads of them, cut there, the variables' scopes off the
 * read path walked in key order, each incident's job past the active elements read by its key. Each
 * call shows the caps it crosses and no other (`CAPS`, request-counts-c8-caps.ts), a lower bound,
 * an undivided container, a cut. A version's element statistics answer after the reads beside them,
 * as a cluster's aggregation does, so reads that race them count alike in every run. Each call's
 * requests are counted per engine and operation, the token endpoint's as `POST {token}`, under the
 * goldens' fixed clock and in UTC. A later page of a process's list is counted after its first page
 * on the same server, as the model pages it, so the floor of the process the list reads holds
 * (`AFTER_FIRST`). The world answers each read as asked or the call fails: a route it lacks, a
 * filter field, operator, order or page field it would not answer as asked, a fixed read's search
 * in a shape it does not declare (medium-c8-shapes.ts), an answer of 400 or more. What the clusters
 * answer that no counted call asks by fails the golden too (`unreached`): a route, a fixed read's
 * shape, a field or an order of the instance and incident searches, a tenant. So each read of
 * c8-core's client the clusters answer is counted, and each field and order of the two searches
 * whose filter a call composes; unseen are a combination of those fields whose every field another
 * call asks by, a read the clusters lack until a call sends it, a value of a field but a tenant,
 * and how many rows an answer holds (where they pass a cap, `CAPS` and the laws hold it). The
 * golden is one file, `__golden__/request-counts-c8.json`, held whole once every call has run and
 * written only by `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const GOLDEN = "request-counts-c8"

/**
 * The clusters: each one's number of the medium engine's processes and the processes of its own it
 * holds (medium-c8-processes.ts). `prod-3` holds the ones past every cap, so they move no count of
 * a read on `prod-1`: eu's fresh incidents would be the newest any scan there reads.
 */
const SHAPES = {
  "prod-1": { keys: 30, outage: true },
  "prod-2": { keys: 12, outage: false },
  "prod-3": { keys: 30, outage: false, tenants: true, settlement: true, retired: true },
} as const

const DEFAULT = "prod-1"
const CAPPED = "prod-3"
const WORLDS: Record<string, MediumCluster> = Object.fromEntries(
  Object.entries(SHAPES).map(([id, shape]) => [id, new MediumCluster(shape)]),
)
const cluster = WORLDS[DEFAULT]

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
 * The caller's business key, which the billing instance it called carries too: the inspection
 * selects the caller, the one match no other match called (#841 M1).
 */
const CALLER_KEY = `bk-${INSTANCE}`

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

/**
 * What the calls read past every cap on `prod-3`: shipping in each of its tenants, eu's call that
 * binds no billing (a container past 10,000 incidents of its own, a cause with more of them in the
 * last hour than its scan holds), and the settlement run, whose lists pass 10,000 rows each.
 */
const ON_CAPPED = { engine: CAPPED }
const SHIPPING = { ...ON_CAPPED, processDefinitionKey: "shipping" }
const IN_EU = { ...SHIPPING, tenantId: TENANTS.eu }
const IN_US = { ...SHIPPING, tenantId: TENANTS.us }
const UNBOUND = { ...ON_CAPPED, activityId: "callBilling", incidentType: "CALLED_ELEMENT_ERROR" }
const RUN_VERSION = WORLDS[CAPPED].versionsOf("settlement")[0]
const RUN = WORLDS[CAPPED].keyOf({ version: RUN_VERSION, n: 0, ended: false })

/** The running instances of process-28's latest version, and a condition on a variable's value. */
const LATEST_RUNNING = { definitionId: LATEST_KEY, scope: "running" }
const ORDER_OF_INSTANCE = { name: "orderId", operator: "equals", value: `bk-${INSTANCE}` }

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
  // The cockpit's jobs after their own first page (#841 J4), the model's tasks (U6).
  ...JOB_AFTER_FIRST,
  // The incident list's failed charges narrowed by their filters, after its first page (#841 M5).
  ...C8_INCIDENT_FILTER_AFTER_FIRST,
  ...TASK_AFTER_FIRST,
  ...C8_CAUSE_AFTER_FIRST,
}

/** Each call by its name in the golden: the tool, a variant after a colon where it has more. */
const CALLS: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ["engine_activity_counts", { processDefinitionKey: PROCESS }],
  ["engine_activity_counts:outage", { processDefinitionKey: "payment" }],
  // One version: its own counts, its jobs without retries counted in it (#841 J6).
  ["engine_activity_counts:version", { processDefinitionKey: PROCESS, version: LATEST.version }],
  // A key in two tenants: in eu alone, its call activity undivided; summed over both.
  ["engine_activity_counts:tenant", IN_EU],
  ["engine_activity_counts:tenants", SHIPPING],
  ["engine_activity_incidents_data", { processDefinitionKey: "payment", activityId: "charge" }],
  ["engine_activity_incidents_data:tenant", { ...IN_EU, activityId: "callBilling" }],
  ["engine_board_data", { board: "fleet" }],
  ["engine_bpmn_xml_data", { processDefinitionId: LATEST_KEY }],
  ["engine_cluster_detail_data", CHARGES],
  ["engine_cluster_detail_data:signature", { ...CHARGES, messageSignature: OUTAGE_SIGNATURE }],
  // More of the cause in the last hour than its scan holds: that hour counted by when they rose.
  ["engine_cluster_detail_data:unbound", UNBOUND],
  ["engine_cockpit_overview_data", {}],
  // A ticket draft of billing's open incident (#841 M4): the incident, its version, its instance.
  ["engine_format_incident_issue", { incidentId: INCIDENT }],
  ["engine_get_board", { board: "fleet" }],
  ["engine_get_process_definition_xml", { processDefinitionId: LATEST_KEY }],
  // An instance's own variables (#841 M3): its list, one by its name, the run's, one of them cut.
  ["engine_get_process_instance_variables", { processInstanceId: INSTANCE }],
  [
    "engine_get_process_instance_variables:name",
    { processInstanceId: INSTANCE, variableName: "amount" },
  ],
  ["engine_get_process_instance_variables:run", { ...ON_CAPPED, processInstanceId: RUN }],
  ["engine_get_screen", { screen: "engine" }],
  ["engine_get_screen:find", { screen: "find", text: `bk-${INSTANCE}` }],
  ["engine_get_screen:find:key", { screen: "find", text: INSTANCE }],
  ["engine_get_screen:incidents", { screen: "incidents" }],
  ["engine_get_screen:incidents-later", LATER_PAGE],
  ["engine_get_screen:incidents-process", PROCESS_INCIDENTS],
  ["engine_get_screen:incidents-process-later", PROCESS_INCIDENTS],
  ["engine_get_screen:incidents-tenant", { screen: "incidents", ...IN_EU }],
  ["engine_get_screen:incidents-version", { screen: "incidents", processDefinitionId: LATEST_KEY }],
  ["engine_get_screen:instance", { screen: "instance", processInstanceId: INSTANCE }],
  ["engine_get_screen:instance:run", { ...ON_CAPPED, screen: "instance", processInstanceId: RUN }],
  [
    "engine_get_screen:instances",
    { screen: "instances", processDefinitionId: LATEST_KEY, scope: "running" },
  ],
  ["engine_get_screen:instances-engine", { screen: "instances", scope: "running" }],
  ["engine_get_screen:instances-process", PROCESS_INSTANCES],
  ["engine_get_screen:instances-process-later", PROCESS_INSTANCES],
  ["engine_get_screen:instances-tenant", { screen: "instances", ...IN_US, scope: "running" }],
  ["engine_get_screen:process", { screen: "process", processDefinitionKey: PROCESS }],
  ["engine_get_screen:process:outage", { screen: "process", processDefinitionKey: "payment" }],
  ["engine_get_screen:process:tenant", { screen: "process", ...IN_EU }],
  ["engine_health_data", {}],
  ["engine_history_timeline_data", { processInstanceId: INSTANCE }],
  ["engine_history_timeline_data:run", { ...ON_CAPPED, processInstanceId: RUN }],
  ["engine_incidents_data", {}],
  ["engine_instance_detail_data", { processInstanceId: INSTANCE }],
  ...JOB_CALLS,
  // The incident list narrowed by its filters, and its feed alike (#841 M5).
  ...C8_INCIDENT_FILTER_CALLS,
  ...taskCalls(cluster),
  // Open root incidents by process and cause (#671 S5), a cause's, its later page and the feed.
  ...C8_CAUSE_CALLS,
  ["engine_instance_detail_data:run", { ...ON_CAPPED, processInstanceId: RUN }],
  // An instance's inspection (#841 M1): by its key, its business key, a process's latest, the run.
  ["engine_inspect_process_instance", { processInstanceId: INSTANCE }],
  ["engine_inspect_process_instance:business-key", { businessKey: CALLER_KEY }],
  ["engine_inspect_process_instance:latest", { processDefinitionKey: PROCESS, latest: true }],
  ["engine_inspect_process_instance:run", { ...ON_CAPPED, processInstanceId: RUN }],
  // Its variables come with the detail's own read, so asking for them costs nothing more (#841 M3).
  [
    "engine_inspect_process_instance:variables",
    { processInstanceId: INSTANCE, includeVariables: true },
  ],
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
  ["engine_open_cockpit:process:tenant", { view: "process-detail", ...IN_EU }],
  ["engine_process_incidents_data", { processDefinitionKey: PROCESS }],
  ["engine_process_incidents_data:outage", { processDefinitionKey: "payment" }],
  ["engine_process_incidents_data:tenant", IN_EU],
  ["engine_process_instances_data", {}],
  ["engine_process_instances_data:process", { processDefinitionKey: PROCESS }],
  ["engine_process_instances_data:process-later", { processDefinitionKey: PROCESS }],
  ["engine_process_instances_data:tenant", { ...SHIPPING, onlyTenant: TENANTS.us }],
  ["engine_process_stats", { processDefinitionKey: PROCESS, bucket: "day" }],
  ["engine_process_stats:outage", { processDefinitionKey: "payment", bucket: "hour" }],
  ["engine_process_stats:tenant", { ...IN_EU, bucket: "hour" }],
  ["engine_screen_find_data", { text: `bk-${INSTANCE}` }],
  ["engine_screen_find_data:key", { text: INSTANCE }],
  ["engine_screen_incident_text_data", { incident: INCIDENT }],
  ["engine_screen_incidents_data", {}],
  ["engine_screen_instance_data", { instance: INSTANCE }],
  ["engine_screen_instance_data:run", { ...ON_CAPPED, instance: RUN }],
  ["engine_screen_instances_data", LATEST_RUNNING],
  ["engine_screen_instances_data:outage", { definitionId: OUTAGE_KEY, scope: "withIncident" }],
  // An instance by the value of a variable: orderId holds its business id.
  ["engine_screen_instances_data:variables", { ...LATEST_RUNNING, variables: [ORDER_OF_INSTANCE] }],
  ["engine_screen_process_data", { process: PROCESS }],
  ["engine_screen_process_data:outage", { process: "payment" }],
  [
    "engine_screen_process_data:tenant",
    { ...ON_CAPPED, process: "shipping", tenantId: TENANTS.us },
  ],
  ["engine_screen_processes_data", {}],
  // Refund's latest version was deleted: its versions are read to find the one the list shows.
  ["engine_screen_processes_data:retired", ON_CAPPED],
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
  engines: [DEFAULT, "prod-2"],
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

const UNANSWERED =
  "extend medium-c8-routes.ts (a fixed read's shape: medium-c8-shapes.ts) so the cluster answers it as asked"
const UNREACHED =
  "add a call that sends it, or drop what no read sends from medium-c8-routes.ts or medium-c8-shapes.ts"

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
    tokenEndpoint.requests.map(() => ({
      engine,
      operation: TOKEN,
      status: 200,
      unread: [],
      answerable: [],
      asked: [],
    })),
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
  return textOf(result)
}

/** The cursor the first page `tool` reads with `args` hands out on `server`: a screen's or a feed's. */
async function nextOf(server: BootedServer, [tool, args]: FirstPage): Promise<string> {
  const result = await server.client.callTool({ name: tool, arguments: args })
  const answer = JSON.parse(textOf(result)) as {
    next?: string | null
    data?: { next?: string | null; cause?: { next: string | null } }
  }
  const next = answer.data?.cause?.next ?? answer.data?.next ?? answer.next ?? null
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
/** Every cluster request of every counted call: what the clusters answer that no call reached. */
const reached: ClusterOperation[] = []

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
    Object.entries(WORLDS).map(async ([id, world]) => {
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
    // Once every call ran: each operation, filter field and order the clusters answer was asked.
    if (CALLS.every(([name]) => Object.hasOwn(measured.calls, name))) {
      expect(unreached(clusterOperations(cluster), reached), UNREACHED).toEqual([])
    }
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
    let text: string
    try {
      const first = AFTER_FIRST[name]
      const after = first === undefined ? {} : { after: await nextOf(server, first) }
      reset()
      text = await callOk(server, name.split(":")[0], { ...args, ...after })
    } finally {
      await server.close()
    }
    expect(capsOf(text), `${name} shows other caps than it crosses`).toEqual(CAPS[name] ?? [])
    expect(unanswered(requests()), UNANSWERED).toEqual([])
    reached.push(...sent)
    const counted = countedOf(requests())
    measured.calls[name] = counted
    expectAsGolden(name, counted, golden.calls[name])
  })
})
