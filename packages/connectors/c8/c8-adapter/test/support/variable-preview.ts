import { InstanceId, type ValueKind, type Variable } from "@miragon/pulse-engine-core"
import { expect, test } from "vitest"
import { C8Adapter } from "../../src/index.js"
import type { RunningCluster } from "./engine-container.js"
import { ClusterCalls, DEFAULT_TENANT, deployModel, until } from "./seed-world.js"

const LONGEST_DEFAULT_PREVIEW_OF_A_SECONDARY_STORAGE = 8_191
const LONG_TEXT = "n".repeat(LONGEST_DEFAULT_PREVIEW_OF_A_SECONDARY_STORAGE * 2 + 1)
const LONG_VALUES = { note: LONG_TEXT, order: { lines: LONG_TEXT } }

function whole(name: keyof typeof LONG_VALUES, kind: ValueKind): Variable {
  return {
    name,
    scope: { kind: "instance" },
    valueJson: JSON.stringify(LONG_VALUES[name]),
    truncated: false,
    kind,
  }
}

function cutOf(variables: readonly Variable[] | undefined): Variable[] | undefined {
  const long = variables?.filter(({ name }) => name in LONG_VALUES)
  return long?.length === Object.keys(LONG_VALUES).length ? long : undefined
}

export function registerVariablePreview(clusterOf: () => RunningCluster): void {
  test("variables: a string and an object past the cluster's preview are listed cut and read whole by their names", async () => {
    const { url, seed, reader } = clusterOf()
    const calls = new ClusterCalls(url, seed)
    const definition = await deployModel(calls, "waits")
    const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
      "/process-instances",
      {
        processDefinitionKey: definition,
        tenantId: DEFAULT_TENANT,
        variables: { orderId: "ORD-LONG-VALUES", ...LONG_VALUES },
      },
    )
    const runtime = new C8Adapter().runtime({ endpoint: url, credentials: reader })
    const id = InstanceId(processInstanceKey)

    const listed = await until("the long values exported", async () =>
      cutOf(await runtime.getInstanceVariables(id)),
    )
    const named = await Promise.all([
      runtime.getInstanceVariables(id, "note"),
      runtime.getInstanceVariables(id, "order"),
    ])

    for (const variable of listed) {
      const wholeJson = JSON.stringify(LONG_VALUES[variable.name as keyof typeof LONG_VALUES])
      expect(variable.truncated, variable.name).toBe(true)
      expect(variable.valueJson.length, variable.name).toBeLessThan(wholeJson.length)
      expect(wholeJson.startsWith(variable.valueJson), variable.name).toBe(true)
    }
    expect(named).toStrictEqual([[whole("note", "string")], [whole("order", "json")]])
  })
}
