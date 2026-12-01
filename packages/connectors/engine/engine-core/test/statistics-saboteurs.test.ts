import { describe, expect, test } from "vitest"
import type { DefinitionId, ElementStatistics, ProcessRuntime } from "../src/index.js"
import { CASE, WORLD_ELEMENT, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"

function undividedAt(elementId: string): Sabotage {
  return (runtime: ProcessRuntime) => ({
    getElementStatistics: async (definitionId: DefinitionId) =>
      (await runtime.getElementStatistics(definitionId)).map((statistic): ElementStatistics =>
        statistic.elementId === elementId ? { ...statistic, undivided: true } : statistic,
      ),
  })
}

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "a call activity it splits still calls its row undivided",
    undividedAt(WORLD_ELEMENT.printShippingLabel),
    [CASE.statisticsCalledIncidents],
  ],
  [
    "a task of a version the split law reads no call in calls its row undivided",
    undividedAt(WORLD_ELEMENT.reviewOrder),
    [CASE.statisticsCalledIncidents],
  ],
]

describe("the statistics laws", () => {
  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })
})
