import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { instanceIdOf, MediumWorld } from "./medium-world.js"

/**
 * The output golden of `engine_format_incident_issue`: the ticket draft the model reads, byte for
 * byte, through the real app (`createApp`) under the goldens' fixed clock and in UTC, with the
 * repository the operator configures (`ENGINE_INCIDENT_ISSUE_REPO`) and the engine's web app the
 * profile names (`cockpitUrl`), so the draft holds its link and its prefilled URL. Camunda 7's from
 * the medium engine of the request-count golden (medium-world.ts): the failed charge of process-28's
 * latest version, its stacktrace condensed; the requests it sent, by operation, sorted. Intended
 * change: `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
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
