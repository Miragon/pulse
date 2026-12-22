/**
 * What `engine_get_screen` refuses of its lists before it reads anything (#767, slices A3 and A4),
 * each a refusal no retry changes (`INVALID_SELECTION`), over each dialect's recorded screen engine
 * (test-support/recorded-screens.ts), which sees no request: an argument a kind does not take or
 * one it needs missing, what the schema does not take, and a version's id or a page's cursor the
 * engine's dialect cannot hold (lib/engine/dialect-arguments.ts). A BPMN process id, which Camunda
 * 8's own API calls processDefinitionId, names no version on a cluster, whose reads would list
 * nothing for it and count exact zeros; a cursor of the other dialect, or one typed, would read
 * the first page again on a cluster and fail as the engine's failure on Camunda 7. The incident
 * list takes a version's id by the same rule and its cursor by its own search's (Camunda 7's names
 * a place within incidents raised at once), so a cluster never hands back its first page as a later
 * one.
 */

import { afterEach, describe, expect, it } from "vitest"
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

describe("what the screen tool refuses of its lists, before it reads", () => {
  it.each([
    [{ screen: "instances" }, "Screen instances needs scope."],
    [
      { screen: "instances", scope: "all", processDefinitionKey: "order", version: 2 },
      "Screen instances takes no version.",
    ],
    [
      {
        screen: "instances",
        scope: "all",
        processDefinitionKey: "order",
        processDefinitionId: "v",
      },
      "Screen instances takes processDefinitionId or processDefinitionKey, not both.",
    ],
    [
      { screen: "incidents", tenantId: "pulse-north" },
      "Screen incidents takes tenantId with processDefinitionKey alone.",
    ],
    [{ screen: "find" }, "Screen find needs text."],
    [{ screen: "find", text: "ORD-1", businessKey: "ORD-1" }, "Screen find takes no businessKey."],
    [
      { screen: "process", processDefinitionKey: "order", scope: "all", after: "50" },
      "Screen process takes no scope or after.",
    ],
    [{ screen: "engine", text: "ORD-1" }, "Screen engine takes no text."],
    [
      { screen: "instance", processInstanceId: "pi-1", activityId: "Task" },
      "Screen instance takes no activityId.",
    ],
  ])("%j: %s", async (args, message) => {
    const { engine, call } = await boot(RECORDED_C7)
    const result = await call("engine_get_screen", args)
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(`[INVALID_SELECTION] ${message}`)
    expect(engine.seen).toEqual([])
  })

  it("refuses what its schema does not take: a scope it does not know, an empty or overlong text", async () => {
    const input = (await boot(RECORDED_C7)).schema("engine_get_screen")
    const refused = [
      { screen: "instances", scope: "open" },
      { screen: "instances", scope: "all", processDefinitionId: "" },
      { screen: "find", text: "   " },
      { screen: "find", text: "x".repeat(257) },
      { screen: "instances", scope: "all", variables: [{ name: "a", operator: "has", value: "" }] },
    ]
    for (const args of refused)
      expect(input.safeParse(args).success, JSON.stringify(args)).toBe(false)
  })
})

describe("what the screen tool refuses of a list that names what its engine's dialect cannot hold", () => {
  const c7 = RECORDED_C7.screen.engine
  const c8 = RECORDED_C8.screen.engine
  it.each([
    [
      "a cluster, a BPMN process id as the version",
      RECORDED_C8,
      { processDefinitionId: "pulse-order" },
      `processDefinitionId "pulse-order" is no version on engine "${c8}": it takes the version's numeric processDefinitionKey, never the BPMN process id, the process screen's data.selected.id.`,
    ],
    [
      "Camunda 7, a version's id no engine assigns",
      RECORDED_C7,
      { processDefinitionId: "pulse order" },
      `processDefinitionId "pulse order" is no version on engine "${c7}": it takes the engine's id of a version (order:3:1f2…), the process screen's data.selected.id.`,
    ],
    [
      "a cluster, Camunda 7's cursor",
      RECORDED_C8,
      { after: "50" },
      `after "50" is no page cursor of engine "${c8}": it takes the next of the page before, as given.`,
    ],
    [
      "Camunda 7, a cluster's cursor",
      RECORDED_C7,
      { after: "50:WzE3MzA4MDAwMDAwMDBd" },
      `after "50:WzE3MzA4MDAwMDAwMDBd" is no page cursor of engine "${c7}": it takes the next of the page before, as given.`,
    ],
  ])("on %s", async (_name, recorded, args, message) => {
    const { engine, call } = await boot(recorded)
    const result = await call("engine_get_screen", { screen: "instances", scope: "all", ...args })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(`[INVALID_SELECTION] ${message}`)
    expect(engine.seen).toEqual([])
  })
})

describe("what the screen tool refuses of an incident list whose version its engine's dialect cannot hold", () => {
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
    const { engine, call } = await boot(recorded)
    const result = await call("engine_get_screen", {
      screen: "incidents",
      processDefinitionId: version,
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(
      `[INVALID_SELECTION] processDefinitionId "${version}" is no version on engine "${recorded.screen.engine}": it takes ${takes}, the process screen's data.selected.id.`,
    )
    expect(engine.seen).toEqual([])
  })
})

describe("what the screen tool refuses of an incident list's cursor its engine's dialect cannot hold", () => {
  it.each([
    ["a cluster, a typed cursor", RECORDED_C8, "abc"],
    ["a cluster, Camunda 7's offset", RECORDED_C8, "54"],
    ["Camunda 7, a typed cursor", RECORDED_C7, "abc"],
    ["Camunda 7, a cluster's cursor", RECORDED_C7, "50:WzE3MzA4MDAwMDAwMDBd"],
  ])("on %s", async (_name, recorded, after) => {
    const { engine, call } = await boot(recorded)
    const result = await call("engine_get_screen", { screen: "incidents", after })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(
      `[INVALID_SELECTION] after "${after}" is no page cursor of engine "${recorded.screen.engine}": it takes the next of the page before, as given.`,
    )
    expect(engine.seen).toEqual([])
  })
})
