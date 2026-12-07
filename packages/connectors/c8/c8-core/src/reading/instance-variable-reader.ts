import { type InstanceId, ValueKinds, type Variable } from "@miragon/pulse-engine-core"
import { Keys } from "../mapping/keys.js"
import type { CamundaClient, VariableView } from "../rest/index.js"

export class InstanceVariableReader {
  constructor(private readonly client: CamundaClient) {}

  async read(instanceId: InstanceId, name?: string): Promise<Variable[] | undefined> {
    if (!Keys.isKey(instanceId)) {
      return undefined
    }
    const [instance, variables] = await Promise.all([
      this.client.instance(instanceId),
      this.client.scopeVariables(instanceId, name),
    ])
    if (instance === undefined) {
      return undefined
    }
    return variables
      .map((variable) => InstanceVariableReader.variableOf(variable))
      .sort((left, right) => (left.name < right.name ? -1 : 1))
  }

  private static variableOf(variable: VariableView): Variable {
    return {
      name: variable.name,
      scope: { kind: "instance" },
      valueJson: variable.value,
      truncated: variable.truncated,
      kind: ValueKinds.ofJson(variable.value),
    }
  }
}
