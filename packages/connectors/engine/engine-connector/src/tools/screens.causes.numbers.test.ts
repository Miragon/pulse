/**
 * An engine's open root incidents by process and cause on either dialect (#671, slice S5), over
 * each dialect's recorded board engine (c7-core's `C7_BOARD_ENGINE`, recorded on Operaton,
 * c8-core's `C8_BOARD_ENGINE`, on a Camunda 8 cluster) served on loopback and read over the
 * server's own wire: the model's `engine_get_screen` with `screen` `causes` is the feed's answer,
 * a page's (D2), and gives the kit world's two root incidents, each a cause of its own, never the
 * copy pulse-dispatch's call activity holds on Camunda 7 (c7-core's search drops it; a cluster
 * raises none), under the two processes that hold them with the counts the incident list gives.
 *
 * The board read the engine's newest 50 incidents for its incident list tile, the whole list (two
 * on a cluster, three rows with the copy on Camunda 7); the cause list's walk asks for the same
 * list in its own page (500 rows on Camunda 7, 100 on a cluster), which an engine answers alike
 * for a list shorter than either, so each whole incident search of the recording answers the
 * walk's page too (`widened`). A cause's own reads, at its element and type, no recording holds:
 * they are screens.causes.test.ts's and the medium worlds' (the server's numbers test of causes).
 */

import { afterEach, describe, expect, it } from "vitest"
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { C7_BOARD_ENGINE } from "@miragon/pulse-c7-core/testing"
import { C8_BOARD_ENGINE } from "@miragon/pulse-c8-core/testing"
import {
  type RecordedAnswer,
  type RecordedEngine,
  startRecordedEngine,
} from "@miragon/pulse-http/testing/loopback"
import { type CauseListData, type IncidentListData, ScreenFormat } from "@miragon/pulse-screens"
import type { ScreenFormData } from "../data/json-forms.js"
import { engineModule } from "../module.js"
import { ENGINE_SCREEN_CAUSES_DATA } from "../tool-names.js"
import { CAUSE_LIST_FORM } from "./test-support/cause-form.js"
import { feedPayload } from "./test-support/feed-payload.js"

/** A dialect's recorded board engine, its profile, and its whole incident search widened. */
interface Recorded {
  readonly board: typeof C7_BOARD_ENGINE | typeof C8_BOARD_ENGINE
  readonly profile: (origin: string) => Record<string, unknown>
  readonly widened: (answer: RecordedAnswer) => RecordedAnswer | undefined
}

/** The rows a recorded answer holds: a Camunda 7 list's, a cluster's search's items. */
const rowsOf = (answer: RecordedAnswer): readonly unknown[] => {
  const json = "answer" in answer ? answer.answer : undefined
  if (Array.isArray(json)) return json
  return (json as { items?: unknown[] } | undefined)?.items ?? []
}

const RECORDED_C7: Recorded = {
  board: C7_BOARD_ENGINE,
  profile: (origin) => ({ url: `${origin}/engine-rest`, flavor: "operaton" }),
  widened: (answer) => {
    const maxResults = Number(answer.query?.maxResults)
    if (answer.path !== "/engine-rest/incident" || rowsOf(answer).length >= maxResults) {
      return undefined
    }
    return { ...answer, query: { ...answer.query, maxResults: "500" } }
  },
}

const RECORDED_C8: Recorded = {
  board: C8_BOARD_ENGINE,
  profile: (origin) => ({ url: `${origin}/v2`, flavor: "camunda8" }),
  widened: (answer) => {
    const body = answer.body as { page?: { limit?: number } } | undefined
    const limit = body?.page?.limit ?? 0
    if (answer.path !== "/v2/incidents/search" || limit === 0 || rowsOf(answer).length >= limit) {
      return undefined
    }
    return { ...answer, body: { ...body, page: { ...body?.page, limit: 100 } } }
  },
}

const engines: RecordedEngine[] = []

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

interface ToolResultLike {
  readonly isError?: boolean
  readonly content: readonly { readonly text?: string }[]
}

/** The recording's answers, each whole incident search's again in the walk's page. */
function widened(recorded: Recorded): RecordedAnswer[] {
  const answers = recorded.board.answers as readonly RecordedAnswer[]
  return [...answers, ...answers.flatMap((answer) => recorded.widened(answer) ?? [])]
}

/** The server over `recorded`'s engine and its calls, with arguments its schemas took. */
async function boot(recorded: Recorded) {
  const engine = await startRecordedEngine(widened(recorded))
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
  const screen = async (args: Record<string, unknown>) => {
    const result = feedPayload<ScreenFormData>(await call("engine_get_screen", args))
    expect(result).toMatchObject({ formatVersion: ScreenFormat.JSON_VERSION })
    return result.data
  }
  return { engine, call, screen }
}

describe.each([
  ["c7-core's recorded board engine, over the SDK wire", RECORDED_C7],
  ["c8-core's recorded board engine, over the server's Camunda 8 wire", RECORDED_C8],
])("engine_get_screen's causes over %s", (_name, recorded) => {
  it("is the feed's answer: the kit world's two root incidents, each its own cause", async () => {
    const { engine, call, screen } = await boot(recorded)

    const causes = CAUSE_LIST_FORM.parse(await screen({ screen: "causes" }))
    const feed = feedPayload<CauseListData>(await call(ENGINE_SCREEN_CAUSES_DATA, {}))

    expect(engine.unanswered).toEqual([])
    expect(feed).toEqual(causes)
    expect(causes.read).toMatchObject({ incidents: 2, complete: true, olderBefore: null })
    const groups = (causes.groups ?? []).map(({ bpmnProcessId, elementId, count }) => [
      bpmnProcessId,
      elementId,
      count,
    ])
    expect(groups).toEqual(
      expect.arrayContaining([
        ["pulse-order", "Activity_ChargePayment", 1],
        ["pulse-label", "Activity_RenderLabel", 1],
      ]),
    )
    expect(groups).toHaveLength(2)
  })

  it("heads its causes with the processes and counts the incident list gives", async () => {
    const { screen } = await boot(recorded)

    const incidents = (await screen({ screen: "incidents" })) as IncidentListData
    const causes = CAUSE_LIST_FORM.parse(await screen({ screen: "causes" }))

    const counted = (incidents.processes ?? [])
      .filter(({ incidents: open }) => open > 0)
      .map(({ bpmnProcessId, incidents: open }) => [bpmnProcessId, open])
    expect(
      (causes.processes ?? []).map(({ bpmnProcessId, incidents: open }) => [bpmnProcessId, open]),
    ).toEqual(expect.arrayContaining(counted))
    expect(causes.processes).toHaveLength(counted.length)
    expect(causes.totals?.incidents).toBe(incidents.totals?.incidents)
    expect(causes.processes?.every(({ read, incidents: open }) => read === open)).toBe(true)
  })
})
