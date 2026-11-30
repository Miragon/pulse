/**
 * An engine's open root incidents as a screen on either dialect (#767, slice A4): each dialect's
 * recorded board engine (c7-core's `C7_BOARD_ENGINE`, recorded on Operaton, c8-core's
 * `C8_BOARD_ENGINE`, on a Camunda 8 cluster), whose board reads the same two answers the incident
 * list reads (the engine's processes, and the newest 50 of its incidents for its incident list
 * tile), served on loopback and read through the model tool `engine_get_screen` with `screen`
 * `incidents` over the server's own wire. Each gives the kit world's numbers: its two root
 * incidents, never the copy pulse-dispatch's call activity holds on Camunda 7 (c7-core's search
 * drops it; a cluster raises none), beside the two processes that hold them with their counts;
 * its rows are the board tile's, in its order, held to the strict JSON form of version 1
 * (test-support/screen-forms.ts); and it stands on the feeds' floors: the engine screen and the
 * incident list asked alike cost the engine one read of its processes, and the tool and the feed
 * one search. A version's list and a later page, which no recording holds, are
 * screens.incidents.test.ts's and the real engines'.
 */

import { afterEach, describe, expect, it } from "vitest"
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { C7_BOARD_ENGINE } from "@miragon/pulse-c7-core/testing"
import { C8_BOARD_ENGINE } from "@miragon/pulse-c8-core/testing"
import type { BoardData, IncidentListData as BoardIncidentListData } from "@miragon/pulse-board"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { type IncidentListData, ScreenFormat } from "@miragon/pulse-screens"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_INCIDENTS_DATA } from "../tool-names.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { INCIDENT_LIST_FORM } from "./test-support/screen-forms.js"

/** A dialect's recorded board engine, the profile the server reads it through, its processes' read. */
interface Recorded {
  readonly board: typeof C7_BOARD_ENGINE | typeof C8_BOARD_ENGINE
  readonly profile: (origin: string) => Record<string, unknown>
  readonly processesPath: string
}

const RECORDED_C7: Recorded = {
  board: C7_BOARD_ENGINE,
  profile: (origin) => ({ url: `${origin}/engine-rest`, flavor: "operaton" }),
  processesPath: "/engine-rest/process-definition/statistics",
}

const RECORDED_C8: Recorded = {
  board: C8_BOARD_ENGINE,
  profile: (origin) => ({ url: `${origin}/v2`, flavor: "camunda8" }),
  processesPath: "/v2/process-definitions/statistics/process-instances",
}

const engines: RecordedEngine[] = []

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

interface ToolResultLike {
  readonly isError?: boolean
  readonly content: readonly { readonly text?: string }[]
}

/** The server over `recorded`'s engine and its calls, with arguments its schemas took. */
async function boot(recorded: Recorded) {
  const engine = await startRecordedEngine(recorded.board.answers)
  engines.push(engine)
  const profiles = { [recorded.board.engine]: recorded.profile(engine.origin) }
  const recording = recordingModuleServer()
  const config = engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) })
  engineModule.createPlugin(config).register(recording.server)
  const call = async (name: string, args: Record<string, unknown>) => {
    const schema = recording.tool(name).config.inputSchema as z.ZodObject
    const parsed = schema.parse({ engine: recorded.board.engine, ...args })
    return (await recording.tool(name).call(parsed)) as ToolResultLike
  }
  const incidents = async (): Promise<IncidentListData> => {
    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "incidents" }),
    )
    expect(result).toMatchObject({ screen: "incidents", formatVersion: ScreenFormat.JSON_VERSION })
    return INCIDENT_LIST_FORM.parse(result.data)
  }
  return { engine, call, incidents }
}

/** The incidents the recording's board shows in its incident list tile, newest first. */
function tileOf(recorded: Recorded) {
  const tiles = (recorded.board.expected as BoardData).rows.flat()
  const tile = tiles.find((data): data is BoardIncidentListData => data.kind === "incidentList")
  return tile?.groups[0]?.incidents ?? expect.fail("the recording's board lists no incidents")
}

const textOf = (result: ToolResultLike) => result.content.map((part) => part.text ?? "").join("")

describe("the incident list's JSON form of version 1", () => {
  it("holds the conformance kit's fixed world's as it is", () => {
    expect(INCIDENT_LIST_FORM.parse(WORLD_SCREENS.incidentList)).toEqual(WORLD_SCREENS.incidentList)
  })

  it("refuses a key the form does not name, and a form without one it does", () => {
    const withWebApp = { ...WORLD_SCREENS.incidentList, webApp: null }
    expect(INCIDENT_LIST_FORM.safeParse(withWebApp).success).toBe(false)
    const withoutRows = Object.fromEntries(
      Object.entries(WORLD_SCREENS.incidentList).filter(([key]) => key !== "rows"),
    )
    expect(INCIDENT_LIST_FORM.safeParse(withoutRows).success).toBe(false)
  })
})

describe.each([
  ["c7-core's recorded board engine, over the SDK wire", RECORDED_C7],
  ["c8-core's recorded board engine, over the server's Camunda 8 wire", RECORDED_C8],
])("engine_get_screen's incidents over %s", (_name, recorded) => {
  it("gives the kit world's root incidents and the processes that hold them, the board's rows", async () => {
    const { engine, incidents } = await boot(recorded)

    const data = await incidents()

    expect(engine.unanswered).toEqual([])
    expect(ScreenFigures.incidentList(data)).toEqual(
      ScreenFigures.incidentList(WORLD_SCREENS.incidentList),
    )
    expect(data.rows).toMatchObject(tileOf(recorded))
    expect(data.next).toBeNull()
  })

  it("reads the processes once with the engine screen and the rows once with the feed, in the floors", async () => {
    const { engine, call, incidents } = await boot(recorded)
    const processes = () =>
      engine.seen.filter(({ target }) => target.split("?")[0] === recorded.processesPath)

    const screen = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "engine" }),
    )
    const feed = feedPayload(await call(ENGINE_SCREEN_INCIDENTS_DATA, {}))
    const read = engine.seen.length
    const data = await incidents()

    expect(screen.screen).toBe("engine")
    expect(processes()).toHaveLength(1)
    expect(engine.seen).toHaveLength(read)
    expect(data).toEqual(feed)
  })
})

describe("what the screen tool refuses of its incident list, before it reads", () => {
  it.each([
    [{ screen: "incidents", scope: "all" }, "Screen incidents takes no scope."],
    [
      { screen: "incidents", processDefinitionKey: "pulse-order", activityId: "Task" },
      "Screen incidents takes no processDefinitionKey or activityId.",
    ],
    [{ screen: "incidents", text: "ORD-1" }, "Screen incidents takes no text."],
    [
      { screen: "engine", processDefinitionId: "v", after: "50" },
      "Screen engine takes no processDefinitionId or after.",
    ],
  ])("%j: %s", async (args, message) => {
    const { engine, call } = await boot(RECORDED_C7)
    const result = await call("engine_get_screen", args)
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(`[INVALID_SELECTION] ${message}`)
    expect(engine.seen).toEqual([])
  })
})
