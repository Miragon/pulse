/**
 * What `engine_get_screen` refuses of its cause list before it reads anything (#671, slice S5),
 * each a refusal no retry changes (`INVALID_SELECTION`), over each dialect's recorded screen engine
 * (test-support/recorded-screens.ts), which sees no request: an argument the kind does not take, a
 * tenant without a process, a type the engine's dialect cannot hold (a Camunda 7 word on a cluster,
 * which would list nothing and count exact zeros), and a cursor that is none of a cause's or that
 * names no cause, whose page would read the whole engine's walk again. The feed refuses the same
 * cursors in the same names, and takes the page's search, which the model's kind does not; a type
 * its engine cannot hold it answers with no incident (screens.causes.foreign-types.test.ts).
 */

import { afterEach, describe, expect, it } from "vitest"
import { ENGINE_SCREEN_CAUSES_DATA } from "../tool-names.js"
import {
  bootRecorded as boot,
  RECORDED_C7,
  RECORDED_C8,
  recordedEngines,
  textOf,
} from "./test-support/recorded-screens.js"

afterEach(async () => {
  await Promise.all(recordedEngines.splice(0).map((engine) => engine.close()))
})

/** The refusal of `args` by `tool` on `recorded`'s engine, which saw no request. */
async function refusalOf(
  recorded: Parameters<typeof boot>[0],
  tool: string,
  args: Record<string, unknown>,
) {
  const { engine, call } = await boot(recorded)
  const result = await call(tool, args)
  expect(result.isError).toBe(true)
  expect(engine.seen).toEqual([])
  return textOf(result)
}

const CAUSE = { activityId: "Task", incidentType: "failedJob", messageSignature: "boom <n>" }
const NAMES_NO_CAUSE =
  "it pages one cause's incidents, so it takes activityId, incidentType and messageSignature"
const NO_CURSOR = "it takes the next of the page before, as given"

describe("what the screen tool refuses of its cause list, before it reads", () => {
  it.each([
    [{ screen: "causes", scope: "all" }, "Screen causes takes no scope."],
    [{ screen: "causes", processDefinitionId: "v" }, "Screen causes takes no processDefinitionId."],
    [{ screen: "causes", processInstanceId: "i" }, "Screen causes takes no processInstanceId."],
    [
      { screen: "causes", incidentTimestampAfter: "2026-11-30T12:00:00Z" },
      "Screen causes takes no incidentTimestampAfter.",
    ],
    [
      { screen: "causes", tenantId: "pulse-north" },
      "Screen causes takes tenantId with processDefinitionKey alone.",
    ],
    [
      { screen: "incidents", messageSignature: "boom" },
      "Screen incidents takes no messageSignature.",
    ],
  ])("%j: %s", async (args, message) => {
    expect(await refusalOf(RECORDED_C7, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] ${message}`,
    )
  })

  it.each([
    ["Camunda 7, a cursor beside no cause", RECORDED_C7, { after: "2026-11-30T12:00:00.000Z|1" }],
    [
      "a cluster, a cursor beside an element alone",
      RECORDED_C8,
      {
        activityId: "Task",
        after: "2026-11-30T12:00:00.000Z|1",
      },
    ],
  ])("on %s", async (_name, recorded, args) => {
    expect(await refusalOf(recorded, "engine_get_screen", { screen: "causes", ...args })).toBe(
      `[INVALID_SELECTION] after "${args.after}" is no cursor of engine "${recorded.screen.engine}": ${NAMES_NO_CAUSE}.`,
    )
  })

  it.each([
    ["a typed text", "abc"],
    ["a list's offset", "50"],
    ["no instant before its bar", "yesterday|1"],
  ])("a cursor of a cause on Camunda 7: %s", async (_name, after) => {
    const args = { screen: "causes", ...CAUSE, after }
    expect(await refusalOf(RECORDED_C7, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] after "${after}" is no cursor of engine "${RECORDED_C7.screen.engine}": ${NO_CURSOR}.`,
    )
  })

  it("a Camunda 7 type on a cluster, which no cluster names", async () => {
    const args = { screen: "causes", incidentType: "failedJob" }
    expect(await refusalOf(RECORDED_C8, "engine_get_screen", args)).toMatch(
      `[INVALID_SELECTION] incidentType "failedJob" is no incident type on engine "${RECORDED_C8.screen.engine}": it takes a cluster's word: `,
    )
  })
})

describe("what the cause list feed refuses before it reads", () => {
  it.each([
    [
      "a cursor beside no cause",
      RECORDED_C7,
      { after: "2026-11-30T12:00:00.000Z|1" },
      NAMES_NO_CAUSE,
    ],
    [
      "a typed cursor of a cause",
      RECORDED_C8,
      { ...CAUSE, incidentType: "JOB_NO_RETRIES", after: "abc" },
      NO_CURSOR,
    ],
  ])("%s", async (_name, recorded, args, why) => {
    expect(await refusalOf(recorded, ENGINE_SCREEN_CAUSES_DATA, args)).toBe(
      `[INVALID_SELECTION] after "${args.after}" is no cursor of engine "${recorded.screen.engine}": ${why}.`,
    )
  })

  it("takes the page's search, which the model's kind does not take", async () => {
    const { schema } = await boot(RECORDED_C8)
    const engine = RECORDED_C8.screen.engine

    expect(schema(ENGINE_SCREEN_CAUSES_DATA).safeParse({ engine, q: "card" }).success).toBe(true)
    const asked = { engine, screen: "causes", q: "card" }
    expect(schema("engine_get_screen").safeParse(asked).success).toBe(false)
  })
})
