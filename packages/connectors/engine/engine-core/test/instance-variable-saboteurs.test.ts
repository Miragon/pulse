import { describe, expect, test } from "vitest"
import { ElementId, type InstanceId, type ProcessRuntime, type Variable } from "../src/index.js"
import { CASE, WORLD_LOCAL_VARIABLE, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"

type Variables = readonly Variable[] | undefined

function patchedVariables(
  runtime: ProcessRuntime,
  patch: (variables: Variables, instanceId: InstanceId, name?: string) => Promise<Variables>,
): Partial<ProcessRuntime> {
  return {
    getInstanceVariables: async (instanceId, name) =>
      patch(await runtime.getInstanceVariables(instanceId, name), instanceId, name),
  }
}

function mapped(change: (variable: Variable) => Variable, named?: true): Sabotage {
  return (runtime) =>
    patchedVariables(runtime, (variables, _instanceId, name) =>
      Promise.resolve(
        named === true && name === undefined ? variables : variables?.map((one) => change(one)),
      ),
    )
}

function whenEnded(answer: () => Variables): Sabotage {
  return (runtime) =>
    patchedVariables(runtime, async (variables, instanceId) => {
      const detail = await runtime.getInstanceDetail(instanceId)
      return detail?.instance.state === "completed" ? answer() : variables
    })
}

async function everyScopeOf(runtime: ProcessRuntime, instanceId: InstanceId, name?: string) {
  const detail = await runtime.getInstanceDetail(instanceId)
  return detail?.variables.filter((variable) => name === undefined || variable.name === name)
}

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "it reads every scope of the instance, as its detail does",
    (runtime) => ({
      getInstanceVariables: (instanceId, name) => everyScopeOf(runtime, instanceId, name),
    }),
    [CASE.variablesOwnScope, CASE.variablesOneByName],
  ],
  [
    "it ignores the name and lists the whole scope",
    (runtime) => ({
      getInstanceVariables: (instanceId) => runtime.getInstanceVariables(instanceId),
    }),
    [CASE.variablesOneByName],
  ],
  [
    "it looks a name up in every instance",
    (runtime, harness) => ({
      getInstanceVariables: async (instanceId, name) => {
        const own = await runtime.getInstanceVariables(instanceId, name)
        if (name === undefined || own === undefined || own.length > 0) {
          return own
        }
        const ids = Object.values(harness.world.instanceIds)
        const found = await Promise.all(ids.map((id) => runtime.getInstanceVariables(id, name)))
        return found.flatMap((variables) => variables ?? []).slice(0, 1)
      },
    }),
    [CASE.variablesOneByName],
  ],
  [
    "it answers a named variable as the cut preview of its list",
    mapped((variable) => ({ ...variable, truncated: true }), true),
    [CASE.variablesOfEndedInstance, CASE.variablesOneByName],
  ],
  [
    "it says a value cut that the engine holds whole",
    mapped((variable) => ({ ...variable, truncated: true })),
    [CASE.variablesOwnScope, CASE.variablesOfEndedInstance, CASE.variablesOneByName],
  ],
  [
    "it answers numbers as text",
    mapped((variable) =>
      variable.kind === "integer"
        ? { ...variable, valueJson: JSON.stringify(variable.valueJson) }
        : variable,
    ),
    [CASE.variablesOwnScope, CASE.variablesOneByName],
  ],
  [
    "it names the element of the local variable as every variable's scope",
    mapped((variable) => ({
      ...variable,
      scope: { kind: "element", elementId: ElementId(WORLD_LOCAL_VARIABLE.elementId) },
    })),
    [CASE.variablesOwnScope, CASE.variablesOfEndedInstance, CASE.variablesOneByName],
  ],
  [
    "it lists each variable twice",
    (runtime) =>
      patchedVariables(runtime, (variables) =>
        Promise.resolve(variables && [...variables, ...variables]),
      ),
    [CASE.variablesOwnScope, CASE.variablesOfEndedInstance, CASE.variablesOneByName],
  ],
  ["an ended instance answers no variables", whenEnded(() => []), [CASE.variablesOfEndedInstance]],
  ["an ended instance is unknown", whenEnded(() => undefined), [CASE.variablesOfEndedInstance]],
  [
    "an unknown instance answers no variables instead of none to read",
    (runtime) => patchedVariables(runtime, (variables) => Promise.resolve(variables ?? [])),
    [CASE.variablesOfUnknownInstance],
  ],
  [
    "an unknown name answers none to read, as an unknown instance",
    (runtime) =>
      patchedVariables(runtime, (variables) =>
        Promise.resolve(variables?.length === 0 ? undefined : variables),
      ),
    [CASE.variablesOneByName],
  ],
]

describe("the laws of an instance's own variables", () => {
  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })

  test("hold on the fake, which lists the world's own variables of a running instance", async () => {
    const { runtime, world } = SabotagedRuntime.conforming()

    const variables = await runtime.getInstanceVariables(world.instanceIds["ORD-1001"])

    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.conforming())).toEqual([])
    expect(variables).toStrictEqual([
      {
        name: "route",
        scope: { kind: "instance" },
        valueJson: '"review"',
        truncated: false,
        type: "String",
        kind: "string",
      },
    ])
  })
})
