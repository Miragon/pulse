/**
 * What `engine_get_screen` refuses of an instance list by variable conditions before it reads
 * anything (#980), each a refusal no retry changes (`REFUSED_CONDITION`), over each dialect's
 * recorded screen engine (test-support/recorded-screens.ts), which sees no request: on a cluster a
 * condition of a kind it cannot compare (greater or less than, a date); on Camunda 7 a list no
 * version or process narrows, which would read the history's variables of every instance of the
 * engine, and more than `C7_VARIABLE_CONDITIONS_MOST` conditions. Neither dialect refuses what the
 * other's rule names: a cluster lists its whole engine by a condition, Camunda 7 compares by order
 * and by date.
 */

import { afterEach, describe, expect, it } from "vitest"
import { C7_VARIABLE_CONDITIONS_MOST } from "../lib/shared/variable-conditions-most.js"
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

const c7 = RECORDED_C7.screen.engine
const c8 = RECORDED_C8.screen.engine

/** A process of each recording, by its key. */
const PROCESS = { processDefinitionKey: "pulse-order" }

const condition = (index: number) => ({ name: `v${String(index)}`, operator: "equals", value: "x" })

describe("what the screen tool refuses of a list by variable conditions, before it reads", () => {
  it.each([
    [
      "a cluster, greater than",
      RECORDED_C8,
      { variables: [{ name: "amount", operator: "greaterThan", value: "100" }] },
      `Engine "${c8}" can't compare a variable by greater or less than, so the condition on "amount" finds nothing it can read.`,
    ],
    [
      "a cluster, less than within a process",
      RECORDED_C8,
      { ...PROCESS, variables: [{ name: "amount", operator: "lessThan", value: "1" }] },
      `Engine "${c8}" can't compare a variable by greater or less than, so the condition on "amount" finds nothing it can read.`,
    ],
    [
      "a cluster, a date",
      RECORDED_C8,
      {
        variables: [
          { name: "dueAt", operator: "equals", value: "2026-03-15T10:00:00Z", as: "date" },
        ],
      },
      `Engine "${c8}" can't compare a variable by a date, so the condition on "dueAt" finds nothing it can read.`,
    ],
    [
      "Camunda 7, the whole engine",
      RECORDED_C7,
      { variables: [{ name: "route", operator: "equals", value: "review" }] },
      `Engine "${c7}" lists instances by variable conditions within one process only: name a version (processDefinitionId) or a process (processDefinitionKey).`,
    ],
    [
      "Camunda 7, the whole engine at an element",
      RECORDED_C7,
      {
        activityId: "Activity_ReviewOrder",
        variables: [{ name: "route", operator: "like", value: "rev*" }],
      },
      `Engine "${c7}" lists instances by variable conditions within one process only: name a version (processDefinitionId) or a process (processDefinitionKey).`,
    ],
    [
      "Camunda 7, one condition more than it takes",
      RECORDED_C7,
      {
        ...PROCESS,
        variables: Array.from({ length: C7_VARIABLE_CONDITIONS_MOST + 1 }, (_, at) =>
          condition(at),
        ),
      },
      `Engine "${c7}" takes at most 3 variable conditions, so a list by 4 reads nothing.`,
    ],
  ])("on %s", async (_name, recorded, args, message) => {
    const { engine, call } = await boot(recorded)
    const result = await call("engine_get_screen", { screen: "instances", scope: "all", ...args })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(`[REFUSED_CONDITION] ${message}`)
    expect(engine.seen).toEqual([])
  })

  it("takes three conditions on Camunda 7, the schema's five on a cluster", () => {
    expect(C7_VARIABLE_CONDITIONS_MOST).toBe(3)
  })

  it("refuses Camunda 7's version list by too many conditions as its process list", async () => {
    const { engine, call } = await boot(RECORDED_C7)
    const definitionId = (RECORDED_C7.screen.expected.instanceList as { definitionId: string })
      .definitionId
    const result = await call("engine_get_screen", {
      screen: "instances",
      scope: "running",
      processDefinitionId: definitionId,
      variables: Array.from({ length: 5 }, (_, at) => condition(at)),
    })
    expect(textOf(result)).toBe(
      `[REFUSED_CONDITION] Engine "${c7}" takes at most 3 variable conditions, so a list by 5 reads nothing.`,
    )
    expect(engine.seen).toEqual([])
  })
})
