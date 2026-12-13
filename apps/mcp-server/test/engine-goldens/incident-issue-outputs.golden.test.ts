import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { c8SentLines, type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster, PART } from "./medium-c8-world.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { instanceIdOf, MediumWorld } from "./medium-world.js"

/**
 * The output golden of `engine_format_incident_issue`: the ticket draft the model reads, byte for
 * byte, through the real app (`createApp`) under the goldens' fixed clock and in UTC, with the
 * repository the operator configures (`ENGINE_INCIDENT_ISSUE_REPO`) and the engine's web app the
 * profile names (`cockpitUrl`), so the draft holds its link and its prefilled URL. Camunda 7's from
 * the medium engine of the request-count golden (medium-world.ts): the failed charge of process-28's
 * latest version, its instance's business key, its stacktrace condensed; the requests it sent, by
 * operation, sorted. A Camunda 8 cluster's (#841 M4) from the medium cluster of its request-count
 * golden (medium-c8-world.ts) behind the client credentials grant: the same order's failed charge
 * by its incident's key, read through the engine contract, its business key, Operate's address and
 * no stacktrace, its error text a line alone, named in `unread`; the requests the cluster and its
 * token endpoint saw. Intended change:
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const TOOL = "engine_format_incident_issue"
const REPOSITORY = "acme/orders"

const textOf = (result: unknown) =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text)
    .join("")

beforeAll(() => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
})

afterAll(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe("the ticket draft of a Camunda 7 engine's incident", () => {
  const world = new MediumWorld({ keys: 30 })
  const latest = world.versionsOf("process-28")[0]
  const incidentId = `inc-${instanceIdOf(latest, 6)}`
  let engines: MediumEngines
  let server: BootedServer

  beforeAll(async () => {
    engines = await startMediumEngines({ "prod-1": mediumRoutes(world) })
    server = await bootServer({
      env: {
        ENGINES_JSON: JSON.stringify({
          profiles: {
            "prod-1": {
              url: engines.urlOf("prod-1"),
              cockpitUrl: "https://ops.example.com/camunda/app/cockpit/default/",
              flavor: "cibseven",
            },
          },
        }),
        ENGINE_INCIDENT_ISSUE_REPO: REPOSITORY,
      },
    })
  })

  afterAll(async () => {
    await server?.close()
    await engines?.close()
  })

  it(TOOL, async () => {
    const args = { incidentId }
    engines.reset()
    const result = await server.client.callTool({ name: TOOL, arguments: args })
    expect(result.isError, textOf(result)).not.toBe(true)
    const sent = engines.sent.map(({ operation, status }) => `${operation} ${String(status)}`)
    assertGolden(
      TOOL,
      { tool: TOOL, arguments: args, result: modelResult(result), sent: sent.sort() },
      OUTPUT_DIR,
    )
  })
})

describe("the ticket draft of a Camunda 8 cluster's incident", () => {
  const ENGINE = "prod-1"
  const SECRET = "ENGINE_SECRET_PROD_1"
  const world = new MediumCluster({ keys: 30, outage: true })
  const failed = { version: world.versionsOf("process-28")[0], n: 6, ended: false }
  const incidentId = world.keyOf(failed, PART.incident)
  const sent: ClusterOperation[] = []
  let c8: FakeC8Cluster
  let server: BootedServer

  beforeAll(async () => {
    c8 = await startC8Cluster(clusterAnswer(world, ENGINE, sent))
    const profile = { ...c8.profile(SECRET), cockpitUrl: "https://operate.example.com/operate" }
    server = await bootServer({
      env: {
        ENGINE_BASE_URL: undefined,
        ENGINES_JSON: JSON.stringify({ profiles: { [ENGINE]: profile } }),
        [SECRET]: "secret-of-prod-1",
        ENGINE_INCIDENT_ISSUE_REPO: REPOSITORY,
      },
    })
  })

  afterAll(async () => {
    await server?.close()
    await c8?.close()
  })

  it(`${TOOL}-c8`, async () => {
    const args = { incidentId }
    const result = await server.client.callTool({ name: TOOL, arguments: args })
    expect(result.isError, textOf(result)).not.toBe(true)
    expect(sent.filter(({ status }) => status >= 400)).toEqual([])
    const golden = {
      tool: TOOL,
      arguments: args,
      result: modelResult(result),
      sent: c8SentLines(c8.sent()),
    }
    assertGolden(`${TOOL}-c8`, withoutPorts(golden), OUTPUT_DIR)
  })
})
