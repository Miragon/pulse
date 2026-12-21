import { describe, expect, test } from "vitest"
import { CASE, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "a version names the variables of every version",
    (runtime, harness) => ({
      listVariableNames: async (definitionId) => [
        ...(await runtime.listVariableNames(definitionId)),
        ...(await runtime.listVariableNames(harness.world.definitionIds["dispatch@1"])),
      ],
    }),
    [CASE.variablesNamed],
  ],
  [
    "a version names a variable once per instance",
    (runtime) => ({
      listVariableNames: async (definitionId) => {
        const names = await runtime.listVariableNames(definitionId)
        return [...names, ...names]
      },
    }),
    [CASE.variablesNamed],
  ],
  [
    "a version names its variables by code unit, not the most held first",
    (runtime) => ({
      listVariableNames: async (definitionId) =>
        [...(await runtime.listVariableNames(definitionId))].sort(),
    }),
    [CASE.variablesNamed],
  ],
  [
    "a version names the least held variable first",
    (runtime) => ({
      listVariableNames: async (definitionId) =>
        [...(await runtime.listVariableNames(definitionId))].reverse(),
    }),
    [CASE.variablesNamed],
  ],
  [
    "a version names the variables held alike against code unit order",
    (runtime) => ({
      listVariableNames: async (definitionId) => {
        const [mostHeld, ...rest] = await runtime.listVariableNames(definitionId)
        return mostHeld === undefined ? [] : [mostHeld, ...rest.reverse()]
      },
    }),
    [CASE.variablesNamed],
  ],
]

describe("the law of a version's variable names", () => {
  test.each(SABOTAGES)("catches a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })
})
