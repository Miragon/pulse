import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"

/**
 * The output golden of `engine_process_stats` on a Camunda 8 cluster (#767 B4, #841 J5 and U4):
 * what the model reads of a process's numbers on a cluster, byte for byte, beside Camunda 7's
 * `engine_process_stats.json`, through the real app (`createApp`) under the goldens' fixed clock
 * and in UTC, against the medium cluster of the status's golden (medium-c8-world.ts, four processes
 * and payment's outage) behind the client credentials grant: process-03's running and with
 * incident, its open incidents, its jobs without retries and its open user tasks, the instances in
 * review counted once in its tenant, its starts and ends per day, what a cluster does not read null
 * and named in `unread`, and the requests the cluster and its token endpoint saw. Intended change:
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"
const cluster = new MediumCluster({ keys: 4, outage: true })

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

describe("the model-facing result of a cluster's process numbers", () => {
  it("engine_process_stats", async () => {
    const args = { processDefinitionKey: "process-03", bucket: "day" }
    const result = await server.client.callTool({ name: "engine_process_stats", arguments: args })
    expect(result.isError).not.toBe(true)
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    const golden = {
      tool: "engine_process_stats",
      arguments: args,
      result: modelResult(result),
      sent: c8SentLines(c8.sent()),
    }
    assertGolden("engine_process_stats-c8", withoutPorts(golden), OUTPUT_DIR)
  })
})
