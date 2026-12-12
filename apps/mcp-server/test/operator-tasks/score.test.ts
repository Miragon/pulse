import type { Client } from "@modelcontextprotocol/client"
import { describe, expect, it } from "vitest"
import { CAMUNDA_7_READS } from "./camunda7-reads.js"
import { CAMUNDA_7_WRITES } from "./camunda7-writes.js"
import { CAMUNDA_8_TASKS } from "./camunda8-tasks.js"
import { CAMUNDA_8_WRITES } from "./camunda8-writes.js"
import {
  type Args,
  type ListedTool,
  type OperatorTask,
  refusalOf,
  replay,
  StepFailure,
  type World,
} from "./replay.js"
import { expectScored, readScore } from "./score.js"

/**
 * The score's lines and the harness's own rules: every task has one line and every line a task, an
 * expected failure names a step of its task, each cluster read #841 opens has its task with facts
 * of its question, and a replay fails where the model's call would go wrong, which the suites rely
 * on.
 */

const TASKS: readonly OperatorTask[] = [
  ...CAMUNDA_7_READS,
  ...CAMUNDA_7_WRITES,
  ...CAMUNDA_8_TASKS,
  ...CAMUNDA_8_WRITES,
]
const SCORE = readScore()

describe("the score", () => {
  it("holds one line per task, and none for a task that is gone", () => {
    const ids = TASKS.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(Object.keys(SCORE).sort()).toEqual([...ids].sort())
  })

  it("expects each failure at a step of its task, by a text of it, and says why", () => {
    for (const task of TASKS) {
      const line = SCORE[task.id]
      if (line === "passes") continue
      expect(line.failsAt, task.id).toBeGreaterThanOrEqual(1)
      expect(line.failsAt, task.id).toBeLessThanOrEqual(task.steps.length)
      expect([line.failure.length > 0, line.reason.length > 0], task.id).toEqual([true, true])
    }
  })

  it("gives each slice of #841 that serves the model a cluster read its task, its slice named while it fails", () => {
    const slots = CAMUNDA_8_TASKS.filter(({ slot }) => slot !== undefined)
    expect(slots.map(({ slot }) => slot)).toEqual(["M1", "M3", "M4", "M5", "M6", "U6"])
    for (const { id, slot } of slots) {
      const line = SCORE[id]
      if (line !== "passes") expect(line.reason, id).toContain(`#841 ${slot}`)
    }
  })

  it("holds each slot to facts of its question, which an answer naming its screen and engine alone fails", () => {
    for (const { id, steps } of CAMUNDA_8_TASKS.filter(({ slot }) => slot !== undefined)) {
      const [{ args, answers }] = steps
      const json = {
        screen: (args as Args).screen,
        formatVersion: 1,
        data: { engine: "c8", rows: [] },
      }
      expect(() => answers({ text: JSON.stringify(json), json, sent: [] }, {}), id).toThrow()
    }
  })
})

/** A server of one tool that answers every call with `text`, an error where `isError`. */
function serverOf(text: string, isError = false, problems: string[] = []) {
  const tools: ListedTool[] = [
    {
      name: "engine_get_job_stacktrace",
      inputSchema: { type: "object", properties: { jobId: { type: "string" } } },
    },
  ]
  const callTool = async () => ({ content: [{ type: "text", text }], isError })
  const world: World = { forget: () => {}, sent: () => [], problems: () => problems }
  return { client: { callTool } as unknown as Client, tools, world }
}

/** Two calls of the tool, the second by what the first kept, refused where `refused` says. */
const twice = (refused?: string): OperatorTask => ({
  id: "test/stacktrace",
  asks: "Why did job-1 fail?",
  steps: [
    { tool: "engine_get_job_stacktrace", args: { jobId: "job-1" }, answers: () => ({ n: 1 }) },
    {
      tool: "engine_get_job_stacktrace",
      args: ({ n }) => ({ jobId: `job-${String(n)}` }),
      refused,
      answers: ({ json }) => {
        expect(json).toEqual({ stacktrace: "boom" })
      },
    },
  ],
})

const STACKTRACE = '{"stacktrace":"boom"}'

describe("a replay", () => {
  const { tools } = serverOf("")

  it("refuses a call the server would refuse before it: a tool not listed, a key or value its schema refuses", () => {
    expect(refusalOf(tools, "engine_get_job", {})).toBe(
      "engine_get_job is not on this server's tools/list",
    )
    expect(refusalOf(tools, "engine_get_job_stacktrace", { id: "j" })).toBe(
      "engine_get_job_stacktrace takes no id",
    )
    expect(refusalOf(tools, "engine_get_job_stacktrace", { jobId: 1 })).toBe(
      "engine_get_job_stacktrace refuses its arguments: data/jobId must be string",
    )
  })

  it("holds every step's facts, each step's arguments made of what the steps before kept", async () => {
    expect(await replay(twice(), serverOf(STACKTRACE))).toBeUndefined()
  })

  it.each([
    ["an error", serverOf("[ENGINE_UNREACHABLE] down", true), undefined, "1", "answered an error"],
    ["no refusal", serverOf(STACKTRACE), "[NO]", "2", 'expected the refusal "[NO]"'],
    ["a fact amiss", serverOf('{"stacktrace":"other"}'), undefined, "2", "expected { stacktrace"],
    [
      "past a filter",
      serverOf("{}", false, ["prod-1 GET /job ignores x"]),
      undefined,
      "1",
      "the engines could not answer: prod-1 GET /job ignores x",
    ],
  ])("fails at the step that answers %s", async (_, server, refused, step, why) => {
    expect((await replay(twice(refused), server))?.message).toContain(
      `step ${step} (engine_get_job_stacktrace): ${why}`,
    )
  })
})

describe("a task's outcome against its line", () => {
  const failure = new StepFailure(2, "step 2 (engine_status): [ENGINE_DIALECT_NOT_SERVED] …")
  const expected = { failsAt: 2, failure: "[ENGINE_DIALECT_NOT_SERVED]", reason: "#841 M1" }

  it("passes a task that passes as its line says, and one that fails as its line expects", () => {
    expectScored("passes", "t", undefined)
    expectScored(expected, "t", failure)
  })

  it("fails a task without a line, one that passed, one that fails otherwise and one that passes now", () => {
    expect(() => expectScored(undefined, "t", undefined)).toThrow("t has no line in score.json")
    expect(() => expectScored("passes", "t", failure)).toThrow("t passed before")
    expect(() => expectScored({ ...expected, failsAt: 1 }, "t", failure)).toThrow("otherwise")
    expect(() => expectScored({ ...expected, failure: "[NO]" }, "t", failure)).toThrow("otherwise")
    expect(() => expectScored(expected, "t", undefined)).toThrow(
      't passes now (#841 M1): its line in score.json says "passes"',
    )
  })
})
