/**
 * The model's instance list on a Camunda 7 engine whose history misses the instances its runtime
 * runs (#767, slice A3), over c7-core's recorded screen engine with the version's unfinished
 * history count read as 0 and its history rows cut to the ended one, as at history level NONE
 * (find-data.runtime.test.ts does the same for the search): the history counts no running instance
 * and one in all, while the runtime holds an instance with an incident and the definition
 * statistics count 2 running. The form names that gap as the search does (`historyGap`), a key
 * that keeps the form's version, and every count stays the one the history gave. Where the history
 * misses nothing (the recording as it is) the form names none, screens.lists.numbers.test.ts.
 */

import { afterEach, describe, expect, it } from "vitest"
import type { RecordedAnswer } from "@miragon/pulse-http/testing/loopback"
import { type InstanceListData, ScreenFormat } from "@miragon/pulse-screens"
import type { ScreenFormData } from "../data/json-forms.js"
import { feedPayload } from "./test-support/feed-payload.js"
import { bootRecorded, RECORDED_C7, recordedEngines } from "./test-support/recorded-screens.js"
import { INSTANCE_LIST_FORM } from "./test-support/screen-forms.js"

afterEach(async () => {
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

const LIST = RECORDED_C7.screen.expected.instanceList as InstanceListData

const HISTORY = "/engine-rest/history/process-instance"

/** Whether `answer` asks the history about the recorded list's version. */
const ofTheVersion = (answer: RecordedAnswer) =>
  (answer.body as { processDefinitionId?: string } | undefined)?.processDefinitionId ===
  LIST.definitionId

/** The recording with no history of the version's running instances. */
function withoutRunningHistory(answers: readonly RecordedAnswer[]): RecordedAnswer[] {
  return answers.map((answer) => {
    if (!ofTheVersion(answer) || !("answer" in answer)) return answer
    if (
      answer.path === `${HISTORY}/count` &&
      (answer.body as object & { unfinished?: boolean }).unfinished
    ) {
      return { ...answer, answer: { count: 0 } }
    }
    if (answer.path !== HISTORY) return answer
    const rows = answer.answer as readonly { readonly endTime?: string | null }[]
    return { ...answer, answer: rows.filter((row) => typeof row.endTime === "string") }
  })
}

describe("the model's instance list on a Camunda 7 engine whose history misses running instances", () => {
  it("names the gap beside the history's counts: 2 run, the history holds 1", async () => {
    const { engine, call } = await bootRecorded(RECORDED_C7, withoutRunningHistory)

    const result = feedPayload<ScreenFormData>(
      await call("engine_get_screen", {
        screen: "instances",
        processDefinitionId: LIST.definitionId,
        scope: "all",
      }),
    )

    expect(engine.unanswered).toEqual([])
    expect(result).toMatchObject({ screen: "instances", formatVersion: ScreenFormat.JSON_VERSION })
    const data = INSTANCE_LIST_FORM.parse(result.data)
    expect(data.rows.map(({ businessKey, state }) => [businessKey, state])).toEqual([
      ["ORD-1003", "completed"],
    ])
    expect(data.counts).toStrictEqual({ running: 0, withIncident: 1, ended: 1, all: 1 })
    expect(data.historyGap).toStrictEqual({ running: 2, counted: 1 })
  })

  it("leaves the gap out of the feed's form, which the web app shows beside the process screen", async () => {
    const { call } = await bootRecorded(RECORDED_C7, withoutRunningHistory)

    const feed = feedPayload<InstanceListData>(
      await call("engine_screen_instances_data", {
        definitionId: LIST.definitionId,
        scope: "all",
      }),
    )

    expect(feed.counts).toStrictEqual({ running: 0, withIncident: 1, ended: 1, all: 1 })
    expect(feed).not.toHaveProperty("historyGap")
  })
})
