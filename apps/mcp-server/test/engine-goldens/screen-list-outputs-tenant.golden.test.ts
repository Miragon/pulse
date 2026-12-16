import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { TENANTS } from "./medium-c8-processes.js"
import { businessIdOf } from "./medium-c8-rows.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { type ClusterInstance, MediumCluster } from "./medium-c8-world.js"
import type { State } from "./medium-world.js"

/**
 * Output goldens of the model's lists in a named tenant (#941): `engine_get_screen` of each list
 * kind, `instances`, `find`, `incidents`, `jobs`, `tasks` and `causes`, byte for byte, through the
 * real app (`createApp`) under the goldens' fixed clock and in UTC, on the medium cluster with
 * `shipping` in the tenants eu and us (medium-c8-world.ts, behind the client credentials grant).
 * Each list names the process `shipping` in the tenant eu, so its scope, its process and each row's
 * version name that tenant (`definition.tenantId`), which no list golden of a Camunda 7 engine
 * without tenants holds; narrowed where a kind takes it to one instance of eu's first version,
 * whose charge failed, or that waits at its review, so a golden holds a row or a few. The form is
 * one format for every dialect (`ScreenFormat`), so scripts/artifact-tools.test.mjs holds an
 * artifact's recorded list of each kind to these goldens' shapes joined with the other lists' of
 * its kind (`engine_get_screen-<kind>-tenant`, KIND_GOLDENS), and a list in a named tenant passes.
 * Intended change: `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"
const cluster = new MediumCluster({ keys: 4, outage: false, tenants: true })
/** The process in its tenant, as each list names it. */
const IN_EU = { processDefinitionKey: "shipping", tenantId: TENANTS.eu }
const FIRST =
  cluster.versionsOf("shipping", TENANTS.eu).find(({ version }) => version === 1) ??
  expect.fail("no first version of shipping in eu")

/** The first running instance of eu's first version in `state`. */
function firstIn(state: State): ClusterInstance {
  for (let n = 0; n < FIRST.running; n++) {
    const instance = { version: FIRST, n, ended: false }
    if (cluster.factOf(instance).state === state) return instance
  }
  return expect.fail(`no instance of shipping in eu in ${state}`)
}

const FAILED = firstIn("chargeFailed")
const WAITING = firstIn("review")

let c8: FakeC8Cluster
let server: BootedServer
const sent: ClusterOperation[] = []

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
  c8 = await startC8Cluster(clusterAnswer(cluster, ENGINE, sent))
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

/** The screen's answer to `args` held to its golden `engine_get_screen-<name>`, and its data. */
async function goldenOf(name: string, args: Record<string, unknown>) {
  const before = c8.sent().length
  sent.length = 0
  const result = await server.client.callTool({ name: "engine_get_screen", arguments: args })
  expect(result.isError, textOf(result)).not.toBe(true)
  expect(sent.filter(({ status }) => status >= 400)).toEqual([])
  const golden = {
    tool: "engine_get_screen",
    arguments: args,
    result: modelResult(result),
    sent: c8SentLines(c8.sent().slice(before)),
  }
  assertGolden(`engine_get_screen-${name}`, withoutPorts(golden), OUTPUT_DIR)
  return (JSON.parse(textOf(result)) as { data: Record<string, unknown> }).data
}

/** Each row's version, which names its tenant. */
const definitionsOf = (rows: unknown) =>
  (rows as { definition: { bpmnProcessId: string; tenantId?: string } }[]).map(
    ({ definition }) => ({
      bpmnProcessId: definition.bpmnProcessId,
      tenantId: definition.tenantId,
    }),
  )

const SHIPPING_IN_EU = { bpmnProcessId: "shipping", tenantId: TENANTS.eu }

describe("the model-facing results of the lists in a named tenant", () => {
  it("engine_get_screen of a process's instances in its tenant by a business key", async () => {
    const businessKey = businessIdOf(cluster, FAILED)
    const args = { screen: "instances", scope: "all", businessKey, ...IN_EU }
    const data = await goldenOf("instances-tenant", args)
    expect(data).toMatchObject({ process: SHIPPING_IN_EU })
    expect(definitionsOf(data.rows)).toEqual([SHIPPING_IN_EU])
  })

  it("engine_get_screen of what the search finds by that business key", async () => {
    const data = await goldenOf("find-tenant", {
      screen: "find",
      text: businessIdOf(cluster, FAILED),
    })
    expect(definitionsOf(data.hits)).toEqual([SHIPPING_IN_EU])
  })

  it("engine_get_screen of a process's incidents in its tenant at one instance", async () => {
    const args = { screen: "incidents", processInstanceId: cluster.keyOf(FAILED), ...IN_EU }
    const data = await goldenOf("incidents-tenant", args)
    expect(data).toMatchObject({ process: SHIPPING_IN_EU, processes: null })
    expect(definitionsOf(data.rows)).toEqual([SHIPPING_IN_EU])
  })

  it("engine_get_screen of a process's jobs without retries in its tenant", async () => {
    const data = await goldenOf("jobs-tenant", { screen: "jobs", failedOnly: true, ...IN_EU })
    expect(data).toMatchObject({ scope: SHIPPING_IN_EU, segment: "withoutRetries" })
    const rows = definitionsOf(data.rows)
    expect(rows.length).toBeGreaterThan(0)
    expect(new Set(rows.map(({ tenantId }) => tenantId))).toEqual(new Set([TENANTS.eu]))
  })

  it("engine_get_screen of a process's open tasks in its tenant at one instance", async () => {
    const args = { screen: "tasks", processInstanceId: cluster.keyOf(WAITING), ...IN_EU }
    const data = await goldenOf("tasks-tenant", args)
    expect(definitionsOf(data.rows)).toEqual([SHIPPING_IN_EU])
  })

  it("engine_get_screen of a process's causes in its tenant", async () => {
    const data = await goldenOf("causes-tenant", { screen: "causes", ...IN_EU })
    expect(data).toMatchObject({ filter: SHIPPING_IN_EU, processes: [SHIPPING_IN_EU] })
    const groups = data.groups as { tenantId?: string }[]
    expect(groups.length).toBeGreaterThan(0)
    expect(new Set(groups.map(({ tenantId }) => tenantId))).toEqual(new Set([TENANTS.eu]))
  })
})
