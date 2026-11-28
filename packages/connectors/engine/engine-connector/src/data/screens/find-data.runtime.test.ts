/**
 * The search's feed on a Camunda 7 engine whose history misses running instances (step 24 of
 * #670), over c7-core's recorded screen engine with its history's count read as 0 (as at history
 * level NONE) and the runtime's answers to the search beside it: the feed asks the runtime for the
 * running instances with the text as their id or exact business key (C7Runtime's `findRunning`),
 * finds the running instance DSP-3001 called by its id there, finds the ended ORD-1003 by the
 * history alone, and says it read the runtime (`searchedRuntime`). Where the history misses
 * nothing it asks no runtime (find-data.numbers.test.ts, whose recording names no such read).
 */

import { afterEach, describe, expect, it } from "vitest"
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { C7_SCREEN_ENGINE } from "@miragon/pulse-c7-core/testing"
import {
  type RecordedAnswer,
  type RecordedEngine,
  startRecordedEngine,
} from "@miragon/pulse-http/testing/loopback"
import type { FindScreenData, InstanceScreenData } from "@miragon/pulse-screens"
import { engineModule } from "../../module.js"
import { ENGINE_SCREEN_FIND_DATA } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"

const INSTANCES = "/engine-rest/process-instance"
const HISTORY_COUNT = "/engine-rest/history/process-instance/count"

const called = (C7_SCREEN_ENGINE.expected.calledInstance as InstanceScreenData).instance
const caller = (C7_SCREEN_ENGINE.expected.instance as InstanceScreenData).instance

const page = (more: Record<string, string>, maxResults: string) => ({
  ...more,
  firstResult: "0",
  maxResults,
})

/** The runtime's row of the instance DSP-3001 called, as the recording's runtime answers it. */
function runtimeRow(): unknown {
  const answer = C7_SCREEN_ENGINE.answers.find(
    ({ path, query }) => path === INSTANCES && query?.processInstanceIds === called.id,
  )
  return answer !== undefined && "answer" in answer ? (answer.answer as unknown[])[0] : undefined
}

/** The recording with no history of the running instances, and the runtime's answers beside. */
function withoutHistory(): RecordedAnswer[] {
  const row = runtimeRow()
  const runtime = (query: Record<string, string>, answer: unknown): RecordedAnswer => ({
    method: "GET",
    path: INSTANCES,
    query,
    answer,
  })
  return [
    ...C7_SCREEN_ENGINE.answers.map((answer) =>
      answer.path === HISTORY_COUNT && JSON.stringify(answer.body) === "{}"
        ? { ...answer, answer: { count: 0 } }
        : answer,
    ),
    runtime(page({ businessKey: "ORD-1003" }, "21"), []),
    runtime(page({ processInstanceIds: "ORD-1003" }, "2"), []),
    runtime(page({ businessKey: called.id }, "21"), []),
    runtime(page({ processInstanceIds: called.id }, "2"), [row]),
    runtime(page({ processInstanceIds: called.id, rootProcessInstances: "true" }, "500"), []),
    runtime(page({ subProcessInstance: called.id }, "2"), [{ id: caller.id }]),
  ]
}

const engines: RecordedEngine[] = []

afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

async function boot() {
  const engine = await startRecordedEngine(withoutHistory())
  engines.push(engine)
  const config = engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [C7_SCREEN_ENGINE.engine]: { url: `${engine.origin}/engine-rest`, flavor: "operaton" },
      },
    }),
  })
  const recording = recordingModuleServer()
  engineModule.createPlugin(config).register(recording.server)
  const find = async (text: string) => {
    const feed = recording.tool(ENGINE_SCREEN_FIND_DATA)
    const input = { engine: C7_SCREEN_ENGINE.engine, text }
    return feedPayload<FindScreenData>(
      await feed.call((feed.config.inputSchema as z.ZodObject).parse(input)),
    )
  }
  return { engine, find }
}

describe("the search's feed on a Camunda 7 engine whose history misses running instances", () => {
  it("finds a running instance by its id in the runtime, naming its version and its incident", async () => {
    const { engine, find } = await boot()

    const screen = await find(called.id)

    expect(engine.unanswered).toEqual([])
    expect(screen.hits.map(({ id, state, hasIncident }) => [id, state, hasIncident])).toEqual([
      [called.id, "running", true],
    ])
    expect(screen.hits[0]?.definition).toEqual(called.definition)
    expect(screen.searchedRuntime).toBe(true)
    expect(screen.historyGap?.counted).toBe(0)
  })

  it("finds an ended instance by the history alone, which the runtime holds no more", async () => {
    const { engine, find } = await boot()

    const screen = await find("ORD-1003")

    expect(engine.unanswered).toEqual([])
    expect(screen.hits.map(({ businessKey, state }) => [businessKey, state])).toEqual([
      ["ORD-1003", "completed"],
    ])
    expect(screen.searchedRuntime).toBe(true)
  })
})
