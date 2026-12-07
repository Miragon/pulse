import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import {
  c8SentLines,
  type EngineAnswer,
  type FakeC8Cluster,
  startC8Cluster,
} from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { clusterDate } from "./medium-c8-rows.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster, tenantOf } from "./medium-c8-world.js"

/**
 * The output golden of a cluster's task list as the model reads it (#841, slice U6):
 * `engine_get_screen` of the kind `tasks` for the whole cluster, byte for byte, through the real app
 * (`createApp`) under the goldens' fixed clock and in UTC, on the medium cluster of the instance
 * screen's golden (medium-c8-world.ts, behind the client credentials grant), whose open user tasks
 * count past 10,000, with one open job-worker user task beside them in process-28's latest version
 * (`JOB_WORKER_TASK`), which the world itself never draws, and with a due and a follow-up date on
 * the first task a search lists (`DATED`), which none of the world's tasks carries. So the form
 * shows what a Camunda 7 engine's goldens lack: its count a lower bound (`openTasksAtLeast`),
 * `part`, since the cluster counts the job-worker task its task search cannot list (U2), and a
 * row's `dueAt` and `followUpAt`. scripts/artifact-tools.test.mjs holds an artifact's recorded task
 * list to this golden's shape joined with the Camunda 7 lists' (`engine_get_screen-tasks-c8`,
 * KIND_GOLDENS). Intended change:
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"
const cluster = new MediumCluster({ keys: 30, outage: false })
const LATEST = cluster.versionsOf("process-28")[0] ?? expect.fail("no version")

/** Where the one job-worker user task waits: process-28's latest version, in its tenant. */
const JOB_WORKER_TASK: Readonly<Record<string, string>> = {
  processDefinitionId: "process-28",
  tenantId: tenantOf(LATEST),
  processDefinitionKey: cluster.definitionKeyOf(LATEST),
}

/** The job type of a job-worker user task, by which c8-core counts them. */
const JOB_WORKER_TYPE = "io.camunda.zeebe:userTask"

/**
 * The medium cluster's answers, and a count of one where a jobs search asks for the open job-worker
 * user tasks of a scope that holds `JOB_WORKER_TASK`: one that names none of its fields, or only
 * fields the task matches (an element or an instance it never matches).
 */
function withJobWorkerTask(answer: EngineAnswer): EngineAnswer {
  return (request) => {
    if (request.method !== "POST" || !request.target.endsWith("/v2/jobs/search")) {
      return answer(request)
    }
    const { filter = {} } = JSON.parse(request.body ?? "{}") as { filter?: Record<string, unknown> }
    if (filter.type !== JOB_WORKER_TYPE) return answer(request)
    const scope = Object.entries(filter).filter(
      ([field]) => !["type", "kind", "endTime", "state"].includes(field),
    )
    const holds = scope.every(([field, value]) => JOB_WORKER_TASK[field] === value)
    const page = { hasMoreTotalItems: false, startCursor: null, endCursor: null }
    return { body: { items: [], page: { ...page, totalItems: holds ? 1 : 0 } } }
  }
}

const DAY = 86_400_000

/** The due and follow-up dates of the first task a search lists, a day and two after the clock. */
const DATED = { dueDate: clusterDate(NOW + 2 * DAY), followUpDate: clusterDate(NOW + DAY) }

/** The answers of `answer`, the first task of a user task search's page with `DATED`'s dates. */
function withDatedTask(answer: EngineAnswer): EngineAnswer {
  return (request) => {
    const reply = answer(request)
    if (request.method !== "POST" || !request.target.endsWith("/v2/user-tasks/search")) {
      return reply
    }
    const body = reply.body as { items?: Record<string, unknown>[] } | undefined
    const [first, ...rest] = body?.items ?? []
    if (first === undefined) return reply
    return { ...reply, body: { ...body, items: [{ ...first, ...DATED }, ...rest] } }
  }
}

let c8: FakeC8Cluster
let server: BootedServer
const sent: ClusterOperation[] = []

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
  c8 = await startC8Cluster(withDatedTask(withJobWorkerTask(clusterAnswer(cluster, ENGINE, sent))))
  server = await bootServer({
    env: {
      ENGINE_BASE_URL: undefined,
      [SECRET]: "secret-of-prod-1",
      ENGINES_JSON: JSON.stringify({ profiles: { [ENGINE]: c8.profile(SECRET) } }),
    },
  })
})

afterAll(async () => {
  await server?.close()
  await c8?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const textOf = (result: { content?: unknown }) =>
  (result.content as Array<{ text: string }>)[0]?.text ?? "null"

/** The model's task list of `args` beside the screen's kind, and its form's data. */
async function tasksOf(args: Record<string, unknown>) {
  const result = await server.client.callTool({
    name: "engine_get_screen",
    arguments: { screen: "tasks", ...args },
  })
  expect(result.isError, textOf(result)).not.toBe(true)
  return { result, data: (JSON.parse(textOf(result)) as { data: Record<string, unknown> }).data }
}

describe("the model-facing result of a cluster's task list", () => {
  it("engine_get_screen of the whole cluster's open user tasks, a lower bound and a part", async () => {
    const { result, data } = await tasksOf({})
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    const golden = {
      tool: "engine_get_screen",
      arguments: { screen: "tasks" },
      result: modelResult(result),
      sent: c8SentLines(c8.sent()),
    }
    assertGolden("engine_get_screen-tasks-c8", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({
      scope: {},
      totals: { openTasks: 10_001, openTasksAtLeast: true },
      part: true,
    })
    expect(data.rows).toHaveLength(50)
    expect((data.rows as Record<string, unknown>[])[0]).toMatchObject({
      dueAt: DATED.dueDate,
      followUpAt: DATED.followUpDate,
    })
  })

  it("lists a scope that holds no job-worker user task whole, without a part", async () => {
    const { data } = await tasksOf({ processDefinitionKey: "process-01" })
    expect(data).toMatchObject({ scope: { bpmnProcessId: "process-01" } })
    expect(data).not.toHaveProperty("part")
    expect(data.totals).not.toHaveProperty("openTasksAtLeast")
  })
})
