import type { DefinitionId } from "@miragon/pulse-engine-core"
import { Keys } from "../mapping/keys.js"
import type { CamundaClient, VariableView } from "../rest/index.js"

const NEWEST_INSTANCES = 50
const MOST_VARIABLES = 2000

export class VariableNameReader {
  constructor(private readonly client: CamundaClient) {}

  async read(definitionId: DefinitionId): Promise<string[]> {
    if (!Keys.isKey(definitionId)) {
      return []
    }
    const instances = await this.client.instances(
      { processDefinitionKey: definitionId },
      { limit: NEWEST_INSTANCES },
    )
    if (instances.items.length === 0) {
      return []
    }
    const variables = await this.client.variables(
      instances.items.map((instance) => instance.key),
      MOST_VARIABLES,
    )
    return VariableNameReader.mostHeldFirst(variables)
  }

  private static mostHeldFirst(variables: readonly VariableView[]): string[] {
    const holders = new Map<string, Set<string>>()
    for (const { name, instanceKey } of variables) {
      holders.set(name, (holders.get(name) ?? new Set<string>()).add(instanceKey))
    }
    return [...holders]
      .sort(
        ([name, held], [other, otherHeld]) => otherHeld.size - held.size || (name < other ? -1 : 1),
      )
      .map(([name]) => name)
  }
}
