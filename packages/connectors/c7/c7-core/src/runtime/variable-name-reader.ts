/**
 * The variable names of a version (`listVariableNames` of the engine contract): the names the
 * history keeps for the version's newest instances, without their values, once each, the names
 * most of those instances hold first.
 */

import type { DefinitionId } from "@miragon/pulse-engine-core"
import type { EnginePort } from "../port.js"
import { RAW_VARIABLES_QUERY } from "../variables.js"
import { readHistoricInstances } from "./historic-instances.js"
import { JsonView } from "../json-view.js"

/** The newest instances of a version whose variables are named. */
const SAMPLED_INSTANCES = 50
/** The variables read of them at most. */
const MAX_NAMED_VARIABLES = 2000

/** Reads the variable names of a version over the engine's port. */
export class VariableNameReader {
  constructor(private readonly port: EnginePort) {}

  /**
   * The names of the variables of the version's newest instances, by how many of them hold each
   * name (most first), on a tie by code unit.
   */
  async names(definitionId: DefinitionId): Promise<string[]> {
    const instances = await readHistoricInstances(
      this.port,
      { processDefinitionId: definitionId },
      { firstResult: 0, maxResults: SAMPLED_INSTANCES },
    )
    if (instances.length === 0) {
      return []
    }
    const answer = await this.port.json("queryHistoricVariableInstances", {
      pathArgs: [],
      query: { ...RAW_VARIABLES_QUERY, maxResults: String(MAX_NAMED_VARIABLES) },
      body: { processInstanceIdIn: instances.map((instance) => instance.id) },
    })
    const holders = new Map<string, Set<string>>()
    for (const record of JsonView.listOf(answer, "historic variable instances")) {
      const name = record.requiredString("name")
      const instance = record.requiredString("processInstanceId")
      holders.set(name, (holders.get(name) ?? new Set<string>()).add(instance))
    }
    return [...holders]
      .sort(
        ([name, held], [other, otherHeld]) => otherHeld.size - held.size || byCodeUnit(name, other),
      )
      .map(([name]) => name)
  }
}

function byCodeUnit(name: string, other: string): number {
  return name < other ? -1 : 1
}
