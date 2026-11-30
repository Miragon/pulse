/**
 * Each dialect's recorded screen engine served on loopback with the engine module's plugin over
 * it (c7-core's `C7_SCREEN_ENGINE`, recorded on Operaton, c8-core's `C8_SCREEN_ENGINE`, on a
 * Camunda 8 cluster): a tool's calls with the arguments its schema took. On Camunda 7 the model's
 * instance list reads the history's gap beside the list (data/screens/instance-list-form.ts), so
 * the engine answers those reads too, each derived from the recording: the definition statistics
 * on the chat's floor, which ask for the failed jobs the recording counts beside, and the history's
 * count of a version, its unfinished and its finished instances together. `answers` changes the
 * recording's answers first, as a history that misses instances answers.
 */

import type { z } from "zod"
import { C7_SCREEN_ENGINE } from "@miragon/pulse-c7-core/testing"
import { C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import {
  type RecordedAnswer,
  type RecordedEngine,
  startRecordedEngine,
} from "@miragon/pulse-http/testing/loopback"
import type { InstanceListData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "../../module.js"

/** A dialect's recorded screen engine and the profile the server reads it through. */
export interface Recorded {
  readonly screen: typeof C7_SCREEN_ENGINE | typeof C8_SCREEN_ENGINE
  readonly profile: (origin: string) => Record<string, unknown>
  /** The answers the model's instance list reads beside the recording's on this dialect. */
  readonly beside: (answers: readonly RecordedAnswer[]) => RecordedAnswer[]
}

export interface ToolResultLike {
  readonly isError?: boolean
  readonly content: readonly { readonly text?: string }[]
}

const STATISTICS = "/engine-rest/process-definition/statistics"
const HISTORY_COUNT = "/engine-rest/history/process-instance/count"

/** The JSON the recording answers `path` with, its body `body` where it names one. */
function answerOf(answers: readonly RecordedAnswer[], path: string, body?: object): unknown {
  const found = answers.find(
    (answer) =>
      answer.path === path &&
      (body === undefined || JSON.stringify(answer.body) === JSON.stringify(body)),
  )
  if (found === undefined || !("answer" in found)) throw new Error(`no recorded answer: ${path}`)
  return found.answer
}

/** Camunda 7's answers to the gap's reads of the recorded version's list, from `answers`. */
function c7GapAnswers(answers: readonly RecordedAnswer[]): RecordedAnswer[] {
  const { definitionId } = C7_SCREEN_ENGINE.expected.instanceList as InstanceListData
  const counted = (lifecycle: "unfinished" | "finished") =>
    (
      answerOf(answers, HISTORY_COUNT, {
        processDefinitionId: definitionId,
        [lifecycle]: true,
      }) as {
        count: number
      }
    ).count
  return [
    ...answers,
    {
      method: "GET",
      path: STATISTICS,
      query: { failedJobs: "true", rootIncidents: "true" },
      answer: answerOf(answers, STATISTICS),
    },
    {
      method: "POST",
      path: HISTORY_COUNT,
      body: { processDefinitionId: definitionId },
      answer: { count: counted("unfinished") + counted("finished") },
    },
  ]
}

export const RECORDED_C7: Recorded = {
  screen: C7_SCREEN_ENGINE,
  profile: (origin) => ({ url: `${origin}/engine-rest`, flavor: "operaton" }),
  beside: c7GapAnswers,
}

export const RECORDED_C8: Recorded = {
  screen: C8_SCREEN_ENGINE,
  profile: (origin) => ({ url: `${origin}/v2`, flavor: "camunda8" }),
  beside: (answers) => [...answers],
}

/** The engines a test started, which its `afterEach` closes. */
export const recordedEngines: RecordedEngine[] = []

/**
 * The server over `recorded`'s engine, its answers changed by `answers` first; its calls with
 * arguments its schemas took, and a tool's input schema.
 */
export async function bootRecorded(
  recorded: Recorded,
  answers: (recording: readonly RecordedAnswer[]) => readonly RecordedAnswer[] = (all) => all,
) {
  const engine = await startRecordedEngine(recorded.beside(answers(recorded.screen.answers)))
  recordedEngines.push(engine)
  const profiles = { [recorded.screen.engine]: recorded.profile(engine.origin) }
  const recording = recordingModuleServer()
  const config = engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) })
  engineModule.createPlugin(config).register(recording.server)
  const schema = (name: string) => recording.tool(name).config.inputSchema as z.ZodObject
  const call = async (name: string, args: Record<string, unknown>) => {
    const parsed = schema(name).parse({ engine: recorded.screen.engine, ...args })
    return (await recording.tool(name).call(parsed)) as ToolResultLike
  }
  return { engine, call, schema }
}

/** A tool result's text, its parts joined. */
export const textOf = (result: ToolResultLike) =>
  result.content.map((part) => part.text ?? "").join("")
