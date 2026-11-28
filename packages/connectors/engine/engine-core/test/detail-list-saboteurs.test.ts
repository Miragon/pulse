import { describe, expect, test } from "vitest"
import type { InstanceDetail, ProcessRuntime } from "../src/index.js"
import { CASE, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"

type Lists = InstanceDetail["truncated"]

const WHOLE: Lists = { path: false, incidents: false, waitStates: false, variables: false }

const DROPPED = "giftNote"

function patchedDetail(
  runtime: ProcessRuntime,
  patch: (detail: InstanceDetail) => InstanceDetail,
): Partial<ProcessRuntime> {
  return {
    getInstanceDetail: async (instanceId) => {
      const detail = await runtime.getInstanceDetail(instanceId)
      return detail && patch(detail)
    },
  }
}

function cutVariables(detail: InstanceDetail, truncated: Lists): InstanceDetail {
  const variables = detail.variables.filter((variable) => variable.name !== DROPPED)
  return variables.length === detail.variables.length ? detail : { ...detail, variables, truncated }
}

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "it says a list is cut that the engine holds whole",
    (runtime) =>
      patchedDetail(runtime, (detail) => ({
        ...detail,
        truncated: { ...detail.truncated, waitStates: true },
      })),
    [CASE.detailListsWhole],
  ],
  [
    "it cuts the variables but says the path was cut",
    (runtime) => patchedDetail(runtime, (detail) => cutVariables(detail, { ...WHOLE, path: true })),
    [CASE.detailListsWhole],
  ],
  [
    "it cuts the variables and says every list was cut",
    (runtime) =>
      patchedDetail(runtime, (detail) =>
        cutVariables(detail, { path: true, incidents: true, waitStates: true, variables: true }),
      ),
    [CASE.detailListsWhole],
  ],
  [
    "it cuts the variables and says nothing was cut",
    (runtime) => patchedDetail(runtime, (detail) => cutVariables(detail, WHOLE)),
    [CASE.detailListsWhole],
  ],
]

describe("the law of an instance's lists", () => {
  test.each(SABOTAGES)("catches a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })
})
