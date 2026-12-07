import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { instanceIdOf, MediumWorld } from "./medium-world.js"

/**
 * Output goldens of the instance screen as the model reads it (#841, slice U5): `engine_get_screen`
 * of the kind `instance`, byte for byte, through the real app (`createApp`) under the goldens'
 * fixed clock and in UTC, of an instance that waits at its user task `review`, on each dialect's
 * medium engine: the order n=1 of process-04's latest version on Camunda 7 (medium-world.ts) and of
 * process-28's on the medium cluster (medium-c8-world.ts, behind the client credentials grant).
 * The form is one format for every dialect (`ScreenFormat`); its wait names the user task's task
 * by its id (a cluster's key), its creation and its priority, keys a reader of the form's version
 * passes over, so scripts/artifact-tools.test.mjs holds an artifact's recorded instance screen to
 * the two goldens' shapes joined (`engine_get_screen-instance`, `-instance-c8`). Intended change:
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"
const world = new MediumWorld({ keys: 4 })
const cluster = new MediumCluster({ keys: 30, outage: false })
const C7_INSTANCE = instanceIdOf(world.versionsOf("process-04")[0] ?? expect.fail("no version"), 1)
const C8_INSTANCE = cluster.keyOf({
  version: cluster.versionsOf("process-28")[0] ?? expect.fail("no version"),
  n: 1,
  ended: false,
})

let engines: MediumEngines
let c8: FakeC8Cluster
const sent: ClusterOperation[] = []

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
  engines = await startMediumEngines({ [ENGINE]: mediumRoutes(world) })
  c8 = await startC8Cluster(clusterAnswer(cluster, ENGINE, sent))
})

afterAll(async () => {
  await engines?.close()
  await c8?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The server of one engine, `profile`, its environment besides. */
async function withServer<Result>(
  profile: unknown,
  env: Record<string, string | undefined>,
  read: (server: BootedServer) => Promise<Result>,
): Promise<Result> {
  const server = await bootServer({
    env: { ...env, ENGINES_JSON: JSON.stringify({ profiles: { [ENGINE]: profile } }) },
  })
  try {
    return await read(server)
  } finally {
    await server.close()
  }
}

/** The tool's result as the golden pins it, its form's wait of the user task beside it. */
async function goldenOf(server: BootedServer, processInstanceId: string) {
  const args = { screen: "instance", processInstanceId }
  const result = await server.client.callTool({ name: "engine_get_screen", arguments: args })
  expect(result.isError).not.toBe(true)
  const text = (result.content as Array<{ text: string }>)[0]?.text ?? "null"
  const { data } = JSON.parse(text) as { data: { waits: Array<Record<string, unknown>> } }
  return { args, result: modelResult(result), wait: data.waits[0] }
}

describe("the model-facing result of an instance at its user task", () => {
  it("engine_get_screen of an instance on Camunda 7", async () => {
    engines.reset()
    const profile = { url: engines.urlOf(ENGINE), flavor: "cibseven" }
    const { args, result, wait } = await withServer(profile, {}, (server) =>
      goldenOf(server, C7_INSTANCE),
    )
    const operations = engines.sent.map(({ operation }) => operation).sort()
    const golden = { tool: "engine_get_screen", arguments: args, result, sent: operations }
    assertGolden("engine_get_screen-instance", withoutPorts(golden), OUTPUT_DIR)
    expect(wait).toMatchObject({ kind: "userTask", taskId: `task-${C7_INSTANCE}`, priority: 50 })
  })

  it("engine_get_screen of an instance on a cluster", async () => {
    const env = { ENGINE_BASE_URL: undefined, [SECRET]: "secret-of-prod-1" }
    const { args, result, wait } = await withServer(c8.profile(SECRET), env, (server) =>
      goldenOf(server, C8_INSTANCE),
    )
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    const golden = {
      tool: "engine_get_screen",
      arguments: args,
      result,
      sent: c8SentLines(c8.sent()),
    }
    assertGolden("engine_get_screen-instance-c8", withoutPorts(golden), OUTPUT_DIR)
    expect(wait).toMatchObject({ kind: "userTask", priority: 50 })
    expect(wait?.taskId).toEqual(expect.any(String))
    expect(wait?.createdAt).toEqual(expect.any(String))
  })
})
