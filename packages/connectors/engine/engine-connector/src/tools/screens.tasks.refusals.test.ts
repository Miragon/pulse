/**
 * What `engine_get_screen` refuses of its task list before it reads anything (#841, slice U6), each
 * a refusal no retry changes (`INVALID_SELECTION`), over each dialect's recorded screen engine
 * (test-support/recorded-screens.ts), which sees no request: an argument the kind does not take, a
 * version beside a process, a tenant without a process, and a version's id, an instance's id or a
 * page's cursor the engine's dialect cannot hold (lib/engine/dialect-arguments.ts): a BPMN process
 * id names no version on a cluster, nor an id Camunda 7 gives an instance an instance there, whose
 * task search would list nothing for either and count exact zeros, and a cursor no task search of
 * the dialect hands out would read the first page again on a cluster. Its feed refuses the same ids
 * and cursors in its own names (data/screens/task-list-data.ts), and takes no process or tenant,
 * which the model's list alone takes, as the incident and job lists' feeds take none.
 */

import { afterEach, describe, expect, it } from "vitest"
import { ENGINE_SCREEN_TASKS_DATA } from "../tool-names.js"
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

const C8_VERSION = "the version's numeric processDefinitionKey, never the BPMN process id"
const C7_VERSION = "the engine's id of a version (order:3:1f2…)"
const C8_INSTANCE = "the instance's numeric processInstanceKey"
const C7_INSTANCE = "the engine's id of an instance"
const CURSOR = "the next of the page before, as given"
const UUID = "0488e88f-ea3a-11f1-bff2-824fc9c3c53e"

describe("what the screen tool refuses of its task list, before it reads", () => {
  it.each([
    [{ screen: "tasks", scope: "all" }, "Screen tasks takes no scope."],
    [{ screen: "tasks", failedOnly: true }, "Screen tasks takes no failedOnly."],
    [{ screen: "tasks", businessKey: "ORD-1" }, "Screen tasks takes no businessKey."],
    [
      { screen: "tasks", processDefinitionKey: "order", processDefinitionId: "v" },
      "Screen tasks takes processDefinitionId or processDefinitionKey, not both.",
    ],
    [
      { screen: "tasks", tenantId: "pulse-north" },
      "Screen tasks takes tenantId with processDefinitionKey alone.",
    ],
    [{ screen: "causes", processInstanceId: "pi-1" }, "Screen causes takes no processInstanceId."],
  ])("%j: %s", async (args, message) => {
    expect(await refusalOf(RECORDED_C7, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] ${message}`,
    )
  })
})

describe("what the screen tool refuses of a task list its engine's dialect cannot hold", () => {
  it.each([
    ["a cluster, a BPMN process id as the version", RECORDED_C8, "pulse-order", C8_VERSION],
    ["Camunda 7, a version's id no engine assigns", RECORDED_C7, "pulse order", C7_VERSION],
  ])("on %s", async (_name, recorded, version, takes) => {
    const args = { screen: "tasks", processDefinitionId: version }
    expect(await refusalOf(recorded, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] processDefinitionId "${version}" is no version on engine "${recorded.screen.engine}": it takes ${takes}, the process screen's data.selected.id.`,
    )
  })

  it.each([
    ["a cluster, Camunda 7's id of an instance", RECORDED_C8, UUID, C8_INSTANCE],
    ["Camunda 7, an id no engine assigns", RECORDED_C7, "ORD 1001", C7_INSTANCE],
  ])("an instance on %s", async (_name, recorded, instance, takes) => {
    const args = { screen: "tasks", processInstanceId: instance }
    expect(await refusalOf(recorded, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] processInstanceId "${instance}" is no instance on engine "${recorded.screen.engine}": it takes ${takes}.`,
    )
  })

  it.each([
    ["a cluster, a typed cursor", RECORDED_C8, "abc"],
    ["a cluster, Camunda 7's offset", RECORDED_C8, "54"],
    ["Camunda 7, a typed cursor", RECORDED_C7, "abc"],
    ["Camunda 7, a cluster's cursor", RECORDED_C7, "50:WzE3MzA4MDAwMDAwMDBd"],
  ])("a cursor on %s", async (_name, recorded, after) => {
    const args = { screen: "tasks", after }
    expect(await refusalOf(recorded, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] after "${after}" is no page cursor of engine "${recorded.screen.engine}": it takes ${CURSOR}.`,
    )
  })
})

describe("what the task list feed refuses before it reads", () => {
  it.each([
    ["a cluster, a BPMN process id", RECORDED_C8, "definitionId", "pulse-order", C8_VERSION],
    ["Camunda 7, an id no engine assigns", RECORDED_C7, "definitionId", "pulse order", C7_VERSION],
    ["a cluster, Camunda 7's id of an instance", RECORDED_C8, "instance", UUID, C8_INSTANCE],
    ["Camunda 7, an instance's id no engine assigns", RECORDED_C7, "instance", "a b", C7_INSTANCE],
    ["a cluster, a typed cursor", RECORDED_C8, "after", "abc", CURSOR],
    ["Camunda 7, a cluster's cursor", RECORDED_C7, "after", "50:WzE3MzA4MDAwMDAwMDBd", CURSOR],
  ])("on %s", async (_name, recorded, param, value, takes) => {
    const what = {
      definitionId: "no version on",
      instance: "no instance on",
      after: "no page cursor of",
    }[param]
    expect(await refusalOf(recorded, ENGINE_SCREEN_TASKS_DATA, { [param]: value })).toBe(
      `[INVALID_SELECTION] ${param} "${value}" is ${what} engine "${recorded.screen.engine}": it takes ${takes}.`,
    )
  })

  it("takes no process or tenant, which the model's list alone takes", async () => {
    const { schema } = await boot(RECORDED_C8)
    const engine = RECORDED_C8.screen.engine

    for (const named of [{ process: "pulse-order" }, { tenantId: "pulse-north" }]) {
      const parsed = schema(ENGINE_SCREEN_TASKS_DATA).safeParse({ engine, ...named })
      expect(parsed.success, JSON.stringify(named)).toBe(false)
    }
  })
})
