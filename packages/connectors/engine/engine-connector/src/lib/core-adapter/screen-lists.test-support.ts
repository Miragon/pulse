/**
 * The model's lists as screens on a real engine (#767, slice A3), the checks both engine suites
 * run on their seeded world through the model tool `engine_get_screen` (c7-runtime.engine.test.ts
 * on Operaton and CIB seven, c8-runtime.engine.test.ts on a Camunda 8 cluster): a version's
 * instance list and the search give the kit world's numbers, as the web app's feeds do over the
 * same world; the whole engine's list names each row's version and counts what the engine screen
 * counts, read at the same moment; its element and business key narrow it across every process,
 * and a list by the business key of DSP-3001 marks the instance it called where that instance
 * carries the key too (a cluster hands a called instance its caller's business id, Camunda 7 none,
 * so there the list holds DSP-3001 alone). The suites' other cases may start or end instances
 * around a check, so the whole engine's checks compare with reads of the same moment and look for
 * the world's instances among the rows.
 */

import type { z } from "zod"
import { WORLD_ELEMENT, WORLD_PROCESS, type SeededWorld } from "@miragon/pulse-engine-core/testing"
import type {
  EngineInstanceListData,
  EngineScreenData,
  FindScreenData,
  InstanceListData,
} from "@miragon/pulse-screens"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { expect } from "vitest"
import type { ScreenFormData } from "../../data/json-forms.js"
import { engineModule } from "../../module.js"
import { ENGINE_GET_SCREEN } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"

/** `engine_get_screen` on the suite's engine: its decoded result for `args`. */
export type ScreenRead = (args: Record<string, unknown>) => Promise<ScreenFormData>

/** `engine_get_screen` of the module's plugin over the one engine `profile` names, as configured. */
export function screenToolAt(profile: Record<string, unknown>): ScreenRead {
  const recording = recordingModuleServer()
  const profiles = { conformance: profile }
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const tool = recording.tool(ENGINE_GET_SCREEN)
  return async (args) =>
    feedPayload<ScreenFormData>(
      await tool.call((tool.config.inputSchema as z.ZodObject).parse(args)),
    )
}

interface ScreenListContext {
  readonly screen: ScreenRead
  readonly world: SeededWorld
}

type ScreenListCheck = (context: ScreenListContext) => Promise<void>

/** The form of `kind` that `args` read, failing on another kind. */
async function formOf<Data>(
  screen: ScreenRead,
  kind: ScreenFormData["screen"],
  args: Record<string, unknown>,
): Promise<Data> {
  const result = await screen({ screen: kind, ...args })
  expect(result.screen).toBe(kind)
  return result.data as Data
}

const list = (screen: ScreenRead, args: Record<string, unknown>) =>
  formOf<EngineInstanceListData>(screen, "instances", args)

/** A version's list and the search: the kit world's numbers, as the feeds give them. */
const versionAndSearch: ScreenListCheck = async ({ screen, world }) => {
  const version = await formOf<InstanceListData>(screen, "instances", {
    processDefinitionId: world.definitionIds["order@1"],
    scope: "all",
  })
  expect(version.definitionId).toBe(world.definitionIds["order@1"])
  expect(ScreenFigures.instanceList(version)).toEqual(
    ScreenFigures.instanceList(WORLD_SCREENS.instanceList),
  )
  const found = await formOf<FindScreenData>(screen, "find", { text: "ORD-1003" })
  expect(ScreenFigures.find(found)).toEqual(ScreenFigures.find(WORLD_SCREENS.find))
}

/** The whole engine: each row's version, the engine screen's counts, the world's instances. */
const wholeEngine: ScreenListCheck = async ({ screen, world }) => {
  const running = await list(screen, { scope: "running" })
  const engine = await formOf<EngineScreenData>(screen, "engine", {})
  expect(running).not.toHaveProperty("definitionId")
  expect(running.counts).toMatchObject({
    running: engine.totals.running,
    withIncident: engine.totals.withIncident,
  })
  const versions = new Set(Object.values(world.definitionIds).map(String))
  for (const row of running.rows) expect(versions).toContain(row.definition.id)
  if (running.next === null) {
    const ids = running.rows.map(({ id }) => id)
    for (const alias of ["ORD-1001", "ORD-1002", "ORD-2001", "DSP-3001"] as const) {
      expect(ids).toContain(world.instanceIds[alias])
    }
  }
}

/** The element and the business key narrow the whole engine across every process and version. */
const narrowed: ScreenListCheck = async ({ screen, world }) => {
  const atReview = await list(screen, {
    scope: "running",
    activityId: WORLD_ELEMENT.reviewOrder,
  })
  expect(atReview.rows.map(({ definition }) => definition.bpmnProcessId)).toEqual(
    atReview.rows.map(() => WORLD_PROCESS.order),
  )
  const byId = new Map(atReview.rows.map((row) => [row.id, row.definition.id]))
  expect(byId.get(world.instanceIds["ORD-1001"])).toBe(world.definitionIds["order@1"])
  expect(byId.get(world.instanceIds["ORD-2001"])).toBe(world.definitionIds["order@2"])
  const byKey = await list(screen, { scope: "all", businessKey: "ORD-1002" })
  expect(byKey.rows.map(({ id, definition }) => [id, definition.id])).toEqual([
    [world.instanceIds["ORD-1002"], world.definitionIds["order@1"]],
  ])
  expect(byKey.counts).toMatchObject({ running: 1, withIncident: 1, ended: 0 })
  const dispatch = await list(screen, { scope: "all", businessKey: "DSP-3001" })
  const roots = dispatch.rows.filter((row) => row.called !== true)
  const called = dispatch.rows.filter((row) => row.called === true)
  expect(roots.map(({ id, definition }) => [id, definition.bpmnProcessId])).toEqual([
    [world.instanceIds["DSP-3001"], WORLD_PROCESS.dispatch],
  ])
  expect(called.map(({ definition }) => definition.bpmnProcessId)).toEqual(
    called.map(() => WORLD_PROCESS.label),
  )
  expect(called.length).toBeLessThanOrEqual(1)
  expect(dispatch.counts).toMatchObject({ all: dispatch.rows.length })
}

export const SCREEN_LIST_CHECKS: readonly (readonly [string, ScreenListCheck])[] = [
  [
    "screens: engine_get_screen lists a version's instances and finds one, the kit world's numbers",
    versionAndSearch,
  ],
  [
    "screens: engine_get_screen lists the whole engine, each row its version, the engine screen's counts",
    wholeEngine,
  ],
  [
    "screens: engine_get_screen narrows the whole engine by an element and a business key, marking the instances a caller called",
    narrowed,
  ],
]
