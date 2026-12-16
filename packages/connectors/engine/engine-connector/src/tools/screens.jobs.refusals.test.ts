/**
 * What `engine_get_screen` refuses of its job list before it reads anything (#841, slice M6; #941),
 * each a refusal no retry changes (`INVALID_SELECTION`), over each dialect's recorded screen engine
 * (test-support/recorded-screens.ts), which sees no request: an argument the kind does not take, a
 * version beside a process, a tenant without a process, `failedOnly` on another kind, and a
 * version's id, an instance's id or a page's cursor the engine's dialect cannot hold
 * (lib/engine/dialect-arguments.ts): a BPMN process id names no version on a cluster, nor a Camunda
 * 7 id an instance, whose job search would list nothing for it and count exact zeros, and a cursor
 * no job search of the dialect hands out would read the first page again on a cluster and fail as
 * the engine's failure on Camunda 7, where an element's list pages by the places of the element's
 * list and its body's (`1,-`), which no list without an element hands out, nor the other way
 * round. Its feed refuses the same ids and cursors in its own names
 * (data/screens/job-list-data.ts), and takes no process or tenant, which the model's list alone
 * takes, as the incident list's feed takes none.
 */

import { afterEach, describe, expect, it } from "vitest"
import { ENGINE_SCREEN_JOBS_DATA } from "../tool-names.js"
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

describe("what the screen tool refuses of its job list, before it reads", () => {
  it.each([
    [{ screen: "jobs", scope: "all" }, "Screen jobs takes no scope."],
    [{ screen: "jobs", businessKey: "ORD-1" }, "Screen jobs takes no businessKey."],
    [{ screen: "jobs", incidentType: "failedJob" }, "Screen jobs takes no incidentType."],
    [
      { screen: "jobs", processDefinitionKey: "order", processDefinitionId: "v" },
      "Screen jobs takes processDefinitionId or processDefinitionKey, not both.",
    ],
    [
      { screen: "jobs", tenantId: "pulse-north" },
      "Screen jobs takes tenantId with processDefinitionKey alone.",
    ],
    [{ screen: "incidents", failedOnly: true }, "Screen incidents takes no failedOnly."],
    [{ screen: "engine", failedOnly: false }, "Screen engine takes no failedOnly."],
  ])("%j: %s", async (args, message) => {
    expect(await refusalOf(RECORDED_C7, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] ${message}`,
    )
  })
})

const C8_INSTANCE = "the instance's numeric processInstanceKey"
const C7_INSTANCE = "the engine's id of an instance"
const UUID = "0488e88f-ea3a-11f1-bff2-824fc9c3c53e"

describe("what the screen tool refuses of a job list its engine's dialect cannot hold", () => {
  it.each([
    [
      "a cluster, a BPMN process id as the version",
      RECORDED_C8,
      "pulse-order",
      "the version's numeric processDefinitionKey, never the BPMN process id",
    ],
    [
      "Camunda 7, a version's id no engine assigns",
      RECORDED_C7,
      "pulse order",
      "the engine's id of a version (order:3:1f2…)",
    ],
  ])("on %s", async (_name, recorded, version, takes) => {
    const args = { screen: "jobs", processDefinitionId: version }
    expect(await refusalOf(recorded, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] processDefinitionId "${version}" is no version on engine "${recorded.screen.engine}": it takes ${takes}, the process screen's data.selected.id.`,
    )
  })

  it.each([
    ["a cluster, Camunda 7's id of an instance", RECORDED_C8, UUID, C8_INSTANCE],
    ["Camunda 7, an id no engine assigns", RECORDED_C7, "ORD 1001", C7_INSTANCE],
  ])("an instance on %s", async (_name, recorded, instance, takes) => {
    const args = { screen: "jobs", processInstanceId: instance }
    expect(await refusalOf(recorded, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] processInstanceId "${instance}" is no instance on engine "${recorded.screen.engine}": it takes ${takes}.`,
    )
  })

  it.each([
    ["a cluster, a typed cursor", RECORDED_C8, "abc", {}],
    ["a cluster, Camunda 7's offset", RECORDED_C8, "54", {}],
    ["a cluster, Camunda 7's cursor of an element", RECORDED_C8, "1,-", { activityId: "Task" }],
    ["Camunda 7, a typed cursor", RECORDED_C7, "abc", {}],
    ["Camunda 7, a cluster's cursor", RECORDED_C7, "50:WzE3MzA4MDAwMDAwMDBd", {}],
    ["Camunda 7, an element's cursor without the element", RECORDED_C7, "1,-", {}],
    ["Camunda 7, a cursor without an element at one", RECORDED_C7, "54", { activityId: "Task" }],
  ])("a cursor on %s", async (_name, recorded, after, element) => {
    const args = { screen: "jobs", failedOnly: true, ...element, after }
    expect(await refusalOf(recorded, "engine_get_screen", args)).toBe(
      `[INVALID_SELECTION] after "${after}" is no page cursor of engine "${recorded.screen.engine}": it takes the next of the page before, as given.`,
    )
  })
})

describe("what the job list feed refuses before it reads", () => {
  const C8_VERSION = "the version's numeric processDefinitionKey, never the BPMN process id"
  const C7_VERSION = "the engine's id of a version (order:3:1f2…)"
  const CURSOR = "the next of the page before, as given"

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
    expect(await refusalOf(recorded, ENGINE_SCREEN_JOBS_DATA, { [param]: value })).toBe(
      `[INVALID_SELECTION] ${param} "${value}" is ${what} engine "${recorded.screen.engine}": it takes ${takes}.`,
    )
  })

  it("refuses at an element a cursor of Camunda 7's list without one", async () => {
    const args = { element: "Task", after: "54" }
    expect(await refusalOf(RECORDED_C7, ENGINE_SCREEN_JOBS_DATA, args)).toBe(
      `[INVALID_SELECTION] after "54" is no page cursor of engine "${RECORDED_C7.screen.engine}": it takes ${CURSOR}.`,
    )
  })

  it("takes no process or tenant, which the model's list alone takes", async () => {
    const { schema } = await boot(RECORDED_C8)
    const engine = RECORDED_C8.screen.engine

    for (const named of [{ process: "pulse-order" }, { tenantId: "pulse-north" }]) {
      const parsed = schema(ENGINE_SCREEN_JOBS_DATA).safeParse({ engine, ...named })
      expect(parsed.success, JSON.stringify(named)).toBe(false)
    }
  })
})
