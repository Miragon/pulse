import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { assertGolden } from "../golden.js"
import { withoutPorts } from "./fake-engines.js"
import { modelResult, NOW, OUTPUT_DIR } from "./goldens.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { MediumWorld } from "./medium-world.js"

/**
 * Output goldens of the process screen's two reads (#668, #531): what the model, and a Claude
 * artifact's process screen (templates/claude-artifact, its `camunda8` variant) reads, byte for
 * byte: `engine_get_screen` of a process and `engine_get_process_definition_xml` of the version it
 * shows, through the real app (`createApp`) on the medium engine of the request-count golden
 * (medium-world.ts) under the goldens' fixed clock and in UTC. The screen's form is one format for
 * every dialect (`ScreenFormat`), held to it on recorded engines of both
 * (engine-connector's screens.numbers.test.ts), so scripts/artifact-tools.test.mjs holds the
 * template's recordings of a Camunda 8 cluster to these goldens by shape. Intended change:
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

const ENGINE = "prod-1"
/** process-01 to process-04, the fourth in three versions, calling billing. */
const world = new MediumWorld({ keys: 4 })
const PROCESS = "process-04"

let engines: MediumEngines
let server: BootedServer

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  vi.stubEnv("TZ", "UTC")
  engines = await startMediumEngines({ [ENGINE]: mediumRoutes(world) })
  server = await bootServer({
    env: {
      ENGINES_JSON: JSON.stringify({
        profiles: { [ENGINE]: { url: engines.urlOf(ENGINE), flavor: "cibseven" } },
      }),
    },
  })
})

afterAll(async () => {
  await server?.close()
  await engines?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The tool's result as the golden pins it, with the operations the engine saw for it. */
async function goldenOf(tool: string, args: Record<string, unknown>) {
  engines.reset()
  const result = await server.client.callTool({ name: tool, arguments: args })
  expect(result.isError).not.toBe(true)
  return {
    golden: {
      tool,
      arguments: args,
      result: modelResult(result),
      sent: engines.sent.map(({ operation }) => operation).sort(),
    },
    result,
  }
}

describe("the model-facing results of the process screen's reads", () => {
  it("engine_get_screen of a process, then engine_get_process_definition_xml of the version it shows", async () => {
    const screen = await goldenOf("engine_get_screen", {
      screen: "process",
      processDefinitionKey: PROCESS,
    })
    assertGolden("engine_get_screen", withoutPorts(screen.golden), OUTPUT_DIR)
    const text = (screen.result.content as Array<{ text: string }>)[0]?.text ?? "{}"
    const { data } = JSON.parse(text) as { data: { selected: { id: string } | null } }
    const id = data.selected?.id ?? expect.fail("the screen shows no version")
    const xml = await goldenOf("engine_get_process_definition_xml", { processDefinitionId: id })
    assertGolden("engine_get_process_definition_xml", withoutPorts(xml.golden), OUTPUT_DIR)
  })

  it("are the web app's process screen: its feed's form and the diagram its XML feed gives", async () => {
    const json = (result: { content?: unknown }) =>
      JSON.parse((result.content as Array<{ text: string }>)[0]?.text ?? "null") as Record<
        string,
        unknown
      >
    const call = async (name: string, args: Record<string, unknown>) =>
      json(await server.client.callTool({ name, arguments: args }))
    const tool = await call("engine_get_screen", {
      screen: "process",
      processDefinitionKey: PROCESS,
    })
    const answer = await call("engine_screen_process_data", { process: PROCESS })
    const { webApp, versionsAnsweredAt, ...feed } = answer
    expect(webApp).toBeDefined()
    expect(versionsAnsweredAt).toBe(new Date(NOW).toISOString())
    // The page's form is the feed's without what only the web app reads beside it.
    expect(tool.data).toEqual(feed)
    const { selected } = feed as { selected: { id: string } }
    const page = await call("engine_get_process_definition_xml", {
      processDefinitionId: selected.id,
    })
    const view = await call("engine_bpmn_xml_data", { processDefinitionId: selected.id })
    expect(typeof page.bpmn20Xml).toBe("string")
    expect(page.bpmn20Xml).toBe(view.bpmnXml)
  })
})
