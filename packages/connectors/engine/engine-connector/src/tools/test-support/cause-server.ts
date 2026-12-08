/**
 * The module over a runtime of the engine contract for the cause list's tests (#671, slice S5):
 * the kit's fake read world, or a patch over it, handed in as `runtimeOf`'s answer (each test file
 * mocks engine-runtime.js to read `holder`), on a cluster's profile or a Camunda 7 engine's, with
 * what the list asked the engine (each incident search with its page, each count with its filter)
 * and the model's cause list parsed by its strict form.
 */

import { expect } from "vitest"
import type { z } from "zod"
import type { IncidentFilter, PageRequest, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { CauseListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../../data/json-forms.js"
import { engineModule } from "../../module.js"
import { CAUSE_LIST_FORM } from "./cause-form.js"
import { feedPayload } from "./feed-payload.js"

/** The profiles of a cluster and of a Camunda 7 engine the kit's world stands in for. */
export const CAUSE_PROFILES = {
  cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" },
  c7: { url: "http://127.0.0.1:9/engine-rest", flavor: "operaton" },
} as const

/** What the list asked the engine: each incident search with its page, each count by its filter. */
interface CauseAsked {
  readonly searches: (readonly [IncidentFilter, PageRequest])[]
  readonly counts: IncidentFilter[]
  readonly definitions: number
}

/** A tool's result as the recording server hands it. */
export interface CauseToolResult {
  readonly isError?: boolean
  readonly content: readonly { readonly text?: string }[]
}

/** The text of a tool's result. */
const textOf = (result: CauseToolResult) => result.content.map(({ text }) => text ?? "").join("")

/**
 * The server over the kit's read world, `patch` over it, on `profile`; `holder` is what the test
 * file's mock of `runtimeOf` answers.
 */
export function causeServer(
  holder: { current: unknown },
  profile: keyof typeof CAUSE_PROFILES = "cluster",
  patch: Partial<ProcessRuntime> = {},
) {
  const world: ProcessRuntime = new PatchedRuntime(new FakeEngine(FakeWorld.seed().state), patch)
  const asked = { searches: [], counts: [], definitions: 0 } as {
    searches: (readonly [IncidentFilter, PageRequest])[]
    counts: IncidentFilter[]
    definitions: number
  }
  holder.current = new PatchedRuntime(world, {
    searchIncidents: (filter, page) => {
      asked.searches.push([filter, page])
      return world.searchIncidents(filter, page)
    },
    countIncidents: (filter) => {
      asked.counts.push(filter)
      return world.countIncidents(filter)
    },
    listDefinitions: () => {
      asked.definitions += 1
      return world.listDefinitions()
    },
  })
  const profiles = { [profile]: CAUSE_PROFILES[profile] }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = recording.tool(name)
    return (await tool.call(
      (tool.config.inputSchema as z.ZodObject).parse(args),
    )) as CauseToolResult
  }
  const causes = async (args: Record<string, unknown> = {}): Promise<CauseListData> => {
    const result = await call("engine_get_screen", { screen: "causes", ...args })
    expect(result.isError, textOf(result)).not.toBe(true)
    const form = feedPayload<ScreenFormData>(result)
    if (form.screen !== "causes") throw new Error(`not a cause list: ${form.screen}`)
    return CAUSE_LIST_FORM.parse(form.data)
  }
  return { asked: asked as CauseAsked, call, causes }
}
