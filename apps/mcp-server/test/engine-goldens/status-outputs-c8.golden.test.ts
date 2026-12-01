import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"

/**
 * The output golden of `engine_status` on a Camunda 8 cluster (#767, slice B6): what the model
 * reads of a cluster's triage, byte for byte, beside Camunda 7's `engine_status.json`, through the
 * real app (`createApp`) under the goldens' fixed clock and in UTC, against a medium cluster
 * (medium-c8-world.ts) of four processes and payment's outage behind the client credentials grant:
 * the processes' open incidents, payment's a lower bound past the cluster's 10,000, so the status
 * is critical and says at least; the newest 1,000 incidents grouped by cause, the scan's cut named;
 * what only Camunda 7 reads null and named in `unread`; and the requests the cluster and its token
 * endpoint saw. Intended change:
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

describe("the model-facing result of a cluster's triage", () => {
  it("engine_status", async () => {
    const args = {}
    const result = await server.client.callTool({ name: "engine_status", arguments: args })
    expect(result.isError).not.toBe(true)
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    const golden = {
      tool: "engine_status",
      arguments: args,
      result: modelResult(result),
      sent: c8SentLines(c8.sent()),
    }
    assertGolden("engine_status-c8", withoutPorts(golden), OUTPUT_DIR)
  })
})
