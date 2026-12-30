/**
 * What `engine_get_screen` refuses before it reads anything, each a refusal no retry changes
 * (`INVALID_SELECTION`), over each dialect's recorded screen engine
 * (test-support/recorded-screens.ts), which sees no request: arguments a screen does not take or
 * lacks (#767, #841, #941), and in every list an id or a page's cursor the engine's dialect cannot
 * hold (lib/engine/dialect-arguments.ts). A BPMN process id, which Camunda 8's own API calls
 * processDefinitionId, names no version on a cluster, nor an id Camunda 7 gives an instance an
 * instance there, whose reads would list nothing for either and count exact zeros; a cursor no
 * search of the list hands out would read its first page again on a cluster and fail as the
 * engine's failure on Camunda 7, where an element's jobs page by the places of the element's list
 * and its body's (`1,-`), which no list without an element hands out, nor the other way round.
 *
 * The lists are those of the entries (data/screen-kinds.ts), so a new one is held here from its
 * entry on. The causes' cursor is held in screens.causes.refusals.test.ts, an instance list's
 * variable conditions in screens.variables.refusals.test.ts, an incident type and what a refusal of
 * an instance adds in screens.incident-filters.refusals.test.ts.
 */

import { afterEach, describe, expect, it } from "vitest"
import { type ScreenParam, SCREENS } from "../data/screen-kinds.js"
import type { ScreenKind } from "../schemas/index.js"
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

type Recorded = Parameters<typeof boot>[0]

/** The refusal of `args` on `recorded`'s engine, which saw no request. */
async function refusalOf(recorded: Recorded, args: Record<string, unknown>) {
  const { engine, call } = await boot(recorded)
  const result = await call("engine_get_screen", args)
  expect(result.isError).toBe(true)
  expect(engine.seen).toEqual([])
  return textOf(result)
}

/** The screens that take `param` to narrow what they list, by their entries. */
const listsBy = (param: ScreenParam): readonly ScreenKind[] =>
  (Object.keys(SCREENS) as ScreenKind[]).filter(
    (screen) => SCREENS[screen].takes.includes(param) && !SCREENS[screen].needs.includes(param),
  )

/** The least a call gives `screen` for the refusal to be of what the test adds. */
const least = (screen: ScreenKind) => ({
  screen,
  ...(SCREENS[screen].needs.includes("scope") ? { scope: "all" } : {}),
})

/** Each list by `param` on each case's engine. */
const onEach = <Case extends readonly unknown[]>(
  param: ScreenParam,
  cases: readonly Case[],
): (readonly [ScreenKind, ...Case])[] =>
  listsBy(param).flatMap((screen) => cases.map((one) => [screen, ...one] as const))

describe("what the screen tool refuses of arguments a screen does not take or lacks", () => {
  it.each([
    [{ screen: "engine", text: "ORD-1" }, "Screen engine takes no text."],
    [{ screen: "engine", failedOnly: false }, "Screen engine takes no failedOnly."],
    [
      { screen: "process", processDefinitionKey: "order", scope: "all", after: "50" },
      "Screen process takes no scope or after.",
    ],
    [{ screen: "process", tenantId: "pulse-north" }, "Screen process needs processDefinitionKey."],
    [{ screen: "instance" }, "Screen instance needs processInstanceId."],
    [
      { screen: "instance", processInstanceId: "pi-1", activityId: "Task" },
      "Screen instance takes no activityId.",
    ],
    [{ screen: "instances" }, "Screen instances needs scope."],
    [
      { screen: "instances", scope: "all", processDefinitionKey: "order", version: 2 },
      "Screen instances takes no version.",
    ],
    [{ screen: "find" }, "Screen find needs text."],
    [{ screen: "find", text: "ORD-1", businessKey: "ORD-1" }, "Screen find takes no businessKey."],
    [{ screen: "incidents", failedOnly: true }, "Screen incidents takes no failedOnly."],
    [{ screen: "jobs", scope: "all" }, "Screen jobs takes no scope."],
    [{ screen: "jobs", businessKey: "ORD-1" }, "Screen jobs takes no businessKey."],
    [{ screen: "jobs", incidentType: "failedJob" }, "Screen jobs takes no incidentType."],
    [{ screen: "tasks", scope: "all" }, "Screen tasks takes no scope."],
    [{ screen: "tasks", failedOnly: true }, "Screen tasks takes no failedOnly."],
    [{ screen: "tasks", businessKey: "ORD-1" }, "Screen tasks takes no businessKey."],
  ])("%j: %s", async (args, message) => {
    expect(await refusalOf(RECORDED_C7, args)).toBe(`[INVALID_SELECTION] ${message}`)
  })

  it.each(listsBy("processDefinitionId"))("%s: a version beside a process", async (screen) => {
    const both = { processDefinitionKey: "order", processDefinitionId: "v" }
    expect(await refusalOf(RECORDED_C7, { ...least(screen), ...both })).toBe(
      `[INVALID_SELECTION] Screen ${screen} takes processDefinitionId or processDefinitionKey, not both.`,
    )
  })

  it.each(listsBy("processDefinitionKey"))("%s: a tenant without a process", async (screen) => {
    expect(await refusalOf(RECORDED_C7, { ...least(screen), tenantId: "pulse-north" })).toBe(
      `[INVALID_SELECTION] Screen ${screen} takes tenantId with processDefinitionKey alone.`,
    )
  })

  it("refuses in its schema a scope it does not know, an empty or overlong text", async () => {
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
  it("holds every list to it", () => {
    expect(listsBy("processDefinitionId")).toEqual(["instances", "incidents", "jobs", "tasks"])
    expect(listsBy("processInstanceId")).toEqual(["incidents", "jobs", "tasks"])
    expect(listsBy("after")).toEqual(["instances", "incidents", "jobs", "tasks", "causes"])
  })

  it.each(
    onEach("processDefinitionId", [
      [
        "a cluster, a BPMN process id",
        RECORDED_C8,
        "pulse-order",
        "the version's numeric processDefinitionKey, never the BPMN process id",
      ],
      [
        "Camunda 7, an id no engine assigns",
        RECORDED_C7,
        "pulse order",
        "the engine's id of a version (order:3:1f2…)",
      ],
    ] as const),
  )("%s: a version on %s", async (screen, _name, recorded, processDefinitionId, takes) => {
    expect(await refusalOf(recorded, { ...least(screen), processDefinitionId })).toBe(
      `[INVALID_SELECTION] processDefinitionId "${processDefinitionId}" is no version on engine "${recorded.screen.engine}": it takes ${takes}, the process screen's data.selected.id.`,
    )
  })

  it.each(
    onEach("processInstanceId", [
      [
        "a cluster, Camunda 7's id",
        RECORDED_C8,
        "0488e88f-ea3a-11f1-bff2-824fc9c3c53e",
        "the instance's numeric processInstanceKey",
      ],
      [
        "Camunda 7, an id no engine assigns",
        RECORDED_C7,
        "ORD 1001",
        "the engine's id of an instance",
      ],
    ] as const),
  )("%s: an instance on %s", async (screen, _name, recorded, processInstanceId, takes) => {
    const refusal = await refusalOf(recorded, { ...least(screen), processInstanceId })
    const { foreignInstance } = SCREENS[screen]
    expect(refusal).toBe(
      `[INVALID_SELECTION] processInstanceId "${processInstanceId}" is no instance on engine "${recorded.screen.engine}": it takes ${takes}.${foreignInstance === undefined ? "" : ` ${foreignInstance}`}`,
    )
  })

  const cursorRefusal = (recorded: Recorded, after: string) =>
    `[INVALID_SELECTION] after "${after}" is no page cursor of engine "${recorded.screen.engine}": it takes the next of the page before, as given.`

  it.each(
    onEach("after", [
      ["a cluster, a typed one", RECORDED_C8, "abc"],
      ["a cluster, Camunda 7's", RECORDED_C8, "54"],
      ["Camunda 7, a typed one", RECORDED_C7, "abc"],
      ["Camunda 7, a cluster's", RECORDED_C7, "50:WzE3MzA4MDAwMDAwMDBd"],
    ] as const).filter(([screen]) => screen !== "causes"),
  )("%s: a cursor on %s", async (screen, _name, recorded, after) => {
    expect(await refusalOf(recorded, { ...least(screen), after })).toBe(
      cursorRefusal(recorded, after),
    )
  })

  it.each([
    ["a cluster, Camunda 7's of an element", RECORDED_C8, "1,-", { activityId: "Task" }],
    ["Camunda 7, an element's without the element", RECORDED_C7, "1,-", {}],
    ["Camunda 7, one without an element at one", RECORDED_C7, "54", { activityId: "Task" }],
  ])("jobs: a cursor on %s", async (_name, recorded, after, element) => {
    expect(await refusalOf(recorded, { screen: "jobs", ...element, after })).toBe(
      cursorRefusal(recorded, after),
    )
  })

  it("leaves the id a screen is about to its own read, which answers it as unknown", async () => {
    const { call } = await boot(RECORDED_C8)
    const result = await call("engine_get_screen", {
      screen: "instance",
      processInstanceId: "0488e88f-ea3a-11f1-bff2-824fc9c3c53e",
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/^\[UNKNOWN_INSTANCE\] Instance "0488e88f-/)
  })
})
