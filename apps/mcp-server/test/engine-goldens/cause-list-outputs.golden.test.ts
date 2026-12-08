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
import { MediumWorld } from "./medium-world.js"

/**
 * Output goldens of the model's cause list (#671, slice S5): what the model, and a Claude
 * artifact, reads of `engine_get_screen` with the kind `causes`, byte for byte, through the real
 * app (`createApp`) under the goldens' fixed clock and in UTC: on the medium engine of the
 * instance lists' goldens (medium-world.ts, process-01 to process-04 and billing), the whole
 * engine's open root incidents by process and cause, every one read, beside its incidents outside
 * any process it does not read, and one cause of process-04, the cards declined at its charge,
 * with its incidents' first page; on a medium cluster of the same processes with payment's outage
 * (medium-c8-world.ts), the whole cluster's, whose read stopped at 1,000, so its groups are lower
 * bounds and payment's head one past what the cluster counts. The form is one format for every
 * dialect (`ScreenFormat`), held to it on the recorded engines of both (engine-connector's
 * screens.causes.numbers.test.ts) and past the reads on the medium worlds
 * (cause-list.numbers.test.ts). Intended change:
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
const SECRET = "ENGINE_SECRET_C8"
const world = new MediumWorld({ keys: 4 })
const cluster = new MediumCluster({ keys: 4, outage: true })

/** The cards declined at process-04's charge: its process, element, type and message. */
const DECLINED = {
  screen: "causes",
  processDefinitionKey: "process-04",
  activityId: "charge",
  incidentType: "failedJob",
  messageSignature: "card declined: insufficient funds",
}

let engines: MediumEngines
let c8: FakeC8Cluster
let server: BootedServer
const sent: ClusterOperation[] = []

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
  engines = await startMediumEngines({ [ENGINE]: mediumRoutes(world) })
  c8 = await startC8Cluster(clusterAnswer(cluster, "c8", sent))
  server = await bootServer({
    env: {
      ENGINE_BASE_URL: undefined,
      [SECRET]: "secret-of-c8",
      ENGINES_JSON: JSON.stringify({
        profiles: {
          [ENGINE]: { url: engines.urlOf(ENGINE), flavor: "cibseven" },
          c8: c8.profile(SECRET),
        },
      }),
      ENGINE_DEFAULT: ENGINE,
    },
  })
})

afterAll(async () => {
  await server?.close()
  await engines?.close()
  await c8?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const textOf = (result: { content?: unknown }) =>
  (result.content as Array<{ text: string }>)[0]?.text ?? "null"

/** The tool's result as the golden pins it, with what its engine saw for it, and its data. */
async function goldenOf(args: Record<string, unknown>, seen: () => string[]) {
  const result = await server.client.callTool({ name: "engine_get_screen", arguments: args })
  expect(result.isError, textOf(result)).not.toBe(true)
  return {
    golden: {
      tool: "engine_get_screen",
      arguments: args,
      result: modelResult(result),
      sent: seen(),
    },
    data: (JSON.parse(textOf(result)) as { data: Record<string, unknown> }).data,
  }
}

/** What the Camunda 7 engine saw, by operation. */
const engineSaw = () => engines.sent.map(({ operation }) => operation).sort()

describe("the model-facing results of the cause list", () => {
  it("engine_get_screen of the whole engine's causes, every incident read, the feed's", async () => {
    engines.reset()
    const { golden, data } = await goldenOf({ screen: "causes" }, engineSaw)
    assertGolden("engine_get_screen-causes", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({ read: { complete: true }, unread: ["outsideAnyProcess"] })
    const feed = await server.client.callTool({ name: "engine_screen_causes_data", arguments: {} })
    expect(data).toEqual(JSON.parse(textOf(feed)))
  })

  it("engine_get_screen of a cause of one process and its incidents' first page", async () => {
    engines.reset()
    const { golden, data } = await goldenOf(DECLINED, engineSaw)
    assertGolden("engine_get_screen-causes-cause", withoutPorts(golden), OUTPUT_DIR)
    const { groups, cause } = data as {
      groups: { bpmnProcessId: string; elementId: string; count: number }[]
      cause: { atElement: { count: number }; rows: unknown[] }
    }
    expect(groups.map(({ bpmnProcessId, elementId }) => [bpmnProcessId, elementId])).toEqual([
      ["process-04", "charge"],
    ])
    expect(cause.atElement.count).toBe(groups[0]?.count)
    expect(cause.rows.length).toBeGreaterThan(0)
  })

  it("engine_get_screen of a cluster's causes, its read stopped, its outage past what it counts", async () => {
    sent.length = 0
    const { golden, data } = await goldenOf({ engine: "c8", screen: "causes" }, () =>
      c8SentLines(c8.sent()),
    )
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    assertGolden("engine_get_screen-causes-c8", withoutPorts(golden), OUTPUT_DIR)
    expect(data).toMatchObject({ read: { limit: 1_000, incidents: 1_000, complete: false } })
    expect(data.processes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bpmnProcessId: "payment", incidentsAtLeast: true }),
      ]),
    )
  })
})
