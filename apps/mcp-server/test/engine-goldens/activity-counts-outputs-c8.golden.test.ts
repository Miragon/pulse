import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"

/**
 * The output golden of `engine_activity_counts` on a Camunda 8 cluster (#841 J6): what the model
 * reads of a cluster's process per element, byte for byte, beside Camunda 7's
 * `engine_activity_counts.json`, through the real app (`createApp`) under the goldens' fixed clock
 * and in UTC, against the medium cluster of four processes and payment's outage
 * (medium-c8-world.ts) behind the client credentials grant: payment's versions summed per element,
 * each element's running tokens, open root incidents and incidents of called instances, its jobs
 * without retries (the charge's past the cluster's 10,000 a lower bound, `failedJobsAtLeast`), its
 * open user tasks (none at its service tasks, read for none, #841 U3), its latest incident; what
 * only Camunda 7 reads null (a called instance's latest incident); and the requests the cluster and
 * its token endpoint saw, among them one count of the process's jobs without retries per element
 * with an incident and one of those naming none. Beside it process-04, whose instances wait at
 * their review, a Camunda user task (`engine_activity_counts-c8-review`): the review's open tasks
 * summed over its three versions and the oldest's creation, read by one count of its tasks in its
 * tenant (the cluster's task search and the jobs of its job-worker user tasks) and one search of
 * the oldest, and the requests that call sent. Intended change:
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

/** The counts of `processDefinitionKey` as the model reads them, and the requests the call sent. */
async function countsOf(processDefinitionKey: string) {
  const before = c8.sent().length
  const args = { processDefinitionKey }
  const result = await server.client.callTool({ name: "engine_activity_counts", arguments: args })
  expect(result.isError).not.toBe(true)
  expect(sent.filter(({ status }) => status >= 400)).toEqual([])
  const golden = {
    tool: "engine_activity_counts",
    arguments: args,
    result: modelResult(result),
    sent: c8SentLines(c8.sent().slice(before)),
  }
  return withoutPorts(golden)
}

describe("the model-facing result of a cluster's counts per element", () => {
  it("engine_activity_counts", async () => {
    assertGolden("engine_activity_counts-c8", await countsOf("payment"), OUTPUT_DIR)
  })

  it("engine_activity_counts of a process whose instances wait at a user task", async () => {
    assertGolden("engine_activity_counts-c8-review", await countsOf("process-04"), OUTPUT_DIR)
  })
})
