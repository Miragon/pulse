/**
 * `engine_get_process_definition_xml` on an engine of every dialect (a Claude artifact on a Camunda
 * 8 cluster draws its process with it, templates/claude-artifact): each dialect's recorded screen
 * engine (c7-core's `C7_SCREEN_ENGINE`, c8-core's `C8_SCREEN_ENGINE`) served on loopback, read
 * through the module's own plugin over the server's wire. The tool gives the diagram of the version
 * the process screen names (`engine_get_screen`'s `selected`), the one the web app's process screen
 * draws through the XML feed (`engine_bpmn_xml_data`), through the ONE XML cache, so the feed asks
 * the engine nothing after the tool. That a version a cluster does not know has no XML is the
 * contract's law on real clusters (engine-core's `diagramOfVersion`) and `diagramXmlOf`'s test.
 */

import { afterEach, describe, expect, it } from "vitest"
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { C7_SCREEN_ENGINE } from "@miragon/pulse-c7-core/testing"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { engineModule } from "../module.js"
import { ENGINE_BPMN_XML_DATA, ENGINE_GET_PROCESS_DEFINITION_XML } from "../tool-names.js"
import type { ScreenFormData } from "../data/json-forms.js"
import { feedPayload } from "./test-support/feed-payload.js"

const engines: RecordedEngine[] = []

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** A dialect's recorded screen engine and the profile the server reads it through. */
interface Recorded {
  readonly screen: typeof C7_SCREEN_ENGINE | typeof C8_SCREEN_ENGINE
  readonly profile: (origin: string) => Record<string, unknown>
}

const RECORDED_C7: Recorded = {
  screen: C7_SCREEN_ENGINE,
  profile: (origin) => ({ url: `${origin}/engine-rest`, flavor: "operaton" }),
}

const RECORDED_C8: Recorded = {
  screen: C8_SCREEN_ENGINE,
  profile: (origin) => ({ url: `${origin}/v2`, flavor: "camunda8" }),
}

interface ToolResultLike {
  readonly isError?: boolean
  readonly content: readonly { readonly text?: string }[]
}

/** The server over `recorded`'s screen engine alone, and a call of one of its tools. */
async function boot(recorded: Recorded) {
  const engine = await startRecordedEngine(recorded.screen.answers)
  engines.push(engine)
  const profiles = { [recorded.screen.engine]: recorded.profile(engine.origin) }
  const recording = recordingModuleServer()
  const config = engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) })
  engineModule.createPlugin(config).register(recording.server)
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = recording.tool(name)
    const input = tool.config.inputSchema as z.ZodObject
    return (await tool.call(input.parse(args))) as ToolResultLike
  }
  return { engine, call }
}

/** The definition id of the version the process screen of `recorded` shows. */
function shownVersion(recorded: Recorded): ProcessScreenData {
  return recorded.screen.expected.process as ProcessScreenData
}

describe.each([
  ["c7-core's recorded screen engine, a Camunda 7 engine", RECORDED_C7],
  ["c8-core's recorded screen engine, a Camunda 8 cluster", RECORDED_C8],
])("engine_get_process_definition_xml over %s", (_name, recorded) => {
  it("gives the diagram of the version the process screen shows, the one the XML feed gives, read once", async () => {
    const { engine, call } = await boot(recorded)
    const { bpmnProcessId } = shownVersion(recorded)
    const screen = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "process", processDefinitionKey: bpmnProcessId }),
    )
    const selected = screen.screen === "process" ? screen.data.selected : null
    expect(selected?.id).toBe(shownVersion(recorded).selected?.id)
    const id = selected?.id ?? ""
    const result = await call(ENGINE_GET_PROCESS_DEFINITION_XML, { processDefinitionId: id })
    expect(result.isError, result.content[0]?.text).not.toBe(true)
    const answer = feedPayload<{ id: string; bpmn20Xml: string | null }>(result)
    expect(Object.keys(answer).sort()).toEqual(["bpmn20Xml", "id"])
    expect(answer.id).toBe(id)
    expect(answer.bpmn20Xml).toContain(`id="${bpmnProcessId}"`)
    const read = engine.seen.length
    const feed = feedPayload<{ bpmnXml: string | null }>(
      await call(ENGINE_BPMN_XML_DATA, { processDefinitionId: id }),
    )
    expect(feed.bpmnXml).toBe(answer.bpmn20Xml)
    // The one XML cache: the screen's own read of the diagram, or the tool's, serves the feed.
    expect(engine.seen).toHaveLength(read)
    expect(engine.unanswered).toEqual([])
  })
})

describe("engine_get_process_definition_xml over a Camunda 8 cluster", () => {
  it("offers the cluster in its engine enum, as the screen and board tools do", async () => {
    const recording = recordingModuleServer()
    const profiles = { c8: RECORDED_C8.profile("https://c8.example") }
    const config = engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) })
    engineModule.createPlugin(config).register(recording.server)
    const input = recording.tool(ENGINE_GET_PROCESS_DEFINITION_XML).config
      .inputSchema as z.ZodObject
    expect(input.safeParse({ processDefinitionId: "1", engine: "c8" }).success).toBe(true)
    expect(input.safeParse({ processDefinitionId: "1", engine: "elsewhere" }).success).toBe(false)
  })
})
