import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"

/**
 * The output golden of `engine_inspect_process_instance` on a Camunda 8 cluster (#841 M1): what the
 * model reads of where a cluster's instance waits and why, byte for byte, beside Camunda 7's
 * `engine_inspect_process_instance.json`, through the real app (`createApp`) under the goldens'
 * fixed clock and in UTC, against the medium cluster (medium-c8-world.ts) behind the client
 * credentials grant: the order n=5 of process-28's latest version, which waits at its call activity
 * on a billing instance whose charge failed, with its variables and its path. Camunda 7's keys: the
 * cluster's state and wait words, the wait and the root incident in the instance it called, which
 * runs as its child, its own variables and the newest steps of its path; what only Camunda 7 reads
 * null or left out and named in `unread`; and the requests the cluster and its token endpoint saw. Intended
 * change: `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_PROD_1"
const cluster = new MediumCluster({ keys: 30, outage: false })
const LATEST = cluster.versionsOf("process-28")[0]
const INSTANCE = cluster.keyOf({ version: LATEST, n: 5, ended: false })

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

describe("the model-facing result of a cluster's instance inspection", () => {
  it("engine_inspect_process_instance", async () => {
    const args = { processInstanceId: INSTANCE, includeVariables: true, includeHistory: true }
    const result = await server.client.callTool({
      name: "engine_inspect_process_instance",
      arguments: args,
    })
    expect(result.isError).not.toBe(true)
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    const golden = {
      tool: "engine_inspect_process_instance",
      arguments: args,
      result: modelResult(result),
      sent: c8SentLines(c8.sent()),
    }
    assertGolden("engine_inspect_process_instance-c8", withoutPorts(golden), OUTPUT_DIR)
  })
})
