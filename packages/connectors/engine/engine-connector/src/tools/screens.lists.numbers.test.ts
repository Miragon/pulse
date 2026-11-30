/**
 * The model's lists on either dialect as screens (#767, slice A3, owner decision Q5): each
 * dialect's recorded screen engine (c7-core's `C7_SCREEN_ENGINE`, recorded on Operaton, c8-core's
 * `C8_SCREEN_ENGINE`, on a Camunda 8 cluster) served on loopback, read through the model tool
 * `engine_get_screen` with the kinds `instances` and `find` over the server's own wire. Each gives
 * exactly the form the recording expects, the one the web app's instance list and search feeds
 * give from the same answers (data/screens/process-screen-data.numbers.test.ts,
 * data/screens/find-data.numbers.test.ts), held to the strict JSON forms of version 1
 * (test-support/screen-forms.ts), and stands on the feeds' floors: a caller asking alike through
 * the tool and the feed costs the engine one read, but for the reads of the history's gap the tool
 * makes beside a Camunda 7 list (screens.lists.history-gap.test.ts). The whole engine's list,
 * which no recording holds, is screens.lists.test.ts's and the real engines'; what the tool
 * refuses of its lists, screens.lists.refusals.test.ts's.
 */

import { afterEach, describe, expect, it } from "vitest"
import { type FindScreenData, type InstanceListData, ScreenFormat } from "@miragon/pulse-screens"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import type { ScreenFormData } from "../data/json-forms.js"
import { ENGINE_SCREEN_FIND_DATA, ENGINE_SCREEN_INSTANCES_DATA } from "../tool-names.js"
import { feedPayload } from "./test-support/feed-payload.js"
import {
  bootRecorded as boot,
  type Recorded,
  RECORDED_C7,
  RECORDED_C8,
  recordedEngines,
} from "./test-support/recorded-screens.js"
import { FIND_FORM, INSTANCE_LIST_FORM } from "./test-support/screen-forms.js"

afterEach(async () => {
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

/** A form as the recording expects it, read at another time. */
const atAnyTime = <T extends { asOf: string }>(form: T) => ({ ...form, asOf: undefined })

const expectedList = (recorded: Recorded) =>
  recorded.screen.expected.instanceList as InstanceListData

const expectedFind = (recorded: Recorded, name: "find" | "findById") =>
  recorded.screen.expected[name] as FindScreenData

/** What the tool takes for what the recording's search found by `name`. */
function findArgs(recorded: Recorded, name: "find" | "findById"): Record<string, unknown> {
  const [hit] = expectedFind(recorded, name).hits
  return { screen: "find", text: name === "find" ? hit?.businessKey : hit?.id }
}

describe("the instance list's and the search's JSON forms of version 1", () => {
  it("hold the conformance kit's fixed world's, each as it is", () => {
    expect(INSTANCE_LIST_FORM.parse(WORLD_SCREENS.instanceList)).toEqual(WORLD_SCREENS.instanceList)
    for (const name of ["find", "findById"] as const) {
      expect(FIND_FORM.parse(WORLD_SCREENS[name])).toEqual(WORLD_SCREENS[name])
    }
  })

  it("refuse a key the form does not name, and a form without one it does", () => {
    const list = { ...WORLD_SCREENS.instanceList, webApp: null }
    expect(INSTANCE_LIST_FORM.safeParse(list).success).toBe(false)
    const withoutHits = Object.fromEntries(
      Object.entries(WORLD_SCREENS.find).filter(([key]) => key !== "hits"),
    )
    expect(FIND_FORM.safeParse(withoutHits).success).toBe(false)
  })
})

describe.each([
  ["c7-core's recorded screen engine, over the SDK wire", RECORDED_C7],
  ["c8-core's recorded screen engine, over the server's Camunda 8 wire", RECORDED_C8],
])("engine_get_screen's instances and find over %s", (_name, recorded) => {
  it("gives a version's instance list the recording expects, in the form of its version", async () => {
    const { engine, call } = await boot(recorded)
    const expected = expectedList(recorded)
    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", {
        screen: "instances",
        processDefinitionId: expected.definitionId,
        scope: "all",
      }),
    )
    expect(engine.unanswered).toEqual([])
    expect(result).toMatchObject({ screen: "instances", formatVersion: ScreenFormat.JSON_VERSION })
    const data = INSTANCE_LIST_FORM.parse(result.data)
    expect(atAnyTime(data)).toEqual(atAnyTime(expected))
    expect(ScreenFigures.instanceList(data)).toEqual(
      ScreenFigures.instanceList(WORLD_SCREENS.instanceList),
    )
  })

  it.each(["find", "findById"] as const)(
    "gives what the search finds as the recording's %s, in the form of its version",
    async (name) => {
      const { engine, call } = await boot(recorded)
      const result = feedPayload<ScreenFormData>(
        await call("engine_get_screen", findArgs(recorded, name)),
      )
      expect(engine.unanswered).toEqual([])
      expect(result).toMatchObject({ screen: "find", formatVersion: ScreenFormat.JSON_VERSION })
      const data = FIND_FORM.parse(result.data)
      expect(atAnyTime(data)).toEqual(atAnyTime(expectedFind(recorded, name)))
    },
  )

  it("finds the kit world's ORD-1003 by its business key, the numbers its fixed world gives", async () => {
    const { call } = await boot(recorded)
    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", findArgs(recorded, "find")),
    )
    // By its id a Camunda 8 cluster hands the called instance its caller's business id: by key.
    expect(ScreenFigures.find(FIND_FORM.parse(result.data))).toEqual(
      ScreenFigures.find(WORLD_SCREENS.find),
    )
  })

  it("gives the forms the feeds give, read once for both within the floors, the gap's reads beside", async () => {
    const { engine, call } = await boot(recorded)
    const definitionId = expectedList(recorded).definitionId
    const listFeed = feedPayload(
      await call(ENGINE_SCREEN_INSTANCES_DATA, { definitionId, scope: "all" }),
    )
    const text = expectedFind(recorded, "find").hits[0]?.businessKey
    const findFeed = feedPayload(await call(ENGINE_SCREEN_FIND_DATA, { text }))
    const read = engine.seen.length
    const listTool = feedPayload<ScreenFormData>(
      await call("engine_get_screen", {
        screen: "instances",
        processDefinitionId: definitionId,
        scope: "all",
      }),
    )
    const findTool = feedPayload<ScreenFormData>(
      await call("engine_get_screen", { screen: "find", text: ` ${String(text)} ` }),
    )
    const pathOf = (target: string) => target.split("?")[0]
    expect(
      engine.seen.slice(read).map(({ method, target }) => `${method} ${pathOf(target)}`),
    ).toEqual(
      recorded === RECORDED_C7
        ? [
            "GET /engine-rest/process-definition/statistics",
            "POST /engine-rest/history/process-instance/count",
          ]
        : [],
    )
    expect(listTool.data).toEqual(listFeed)
    expect(findTool.data).toEqual(findFeed)
  })
})
