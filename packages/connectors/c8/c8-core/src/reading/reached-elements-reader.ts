import type { DefinitionRef, ElementId, InstanceId } from "@miragon/pulse-engine-core"
import { DefinitionRefs } from "../mapping/definition-refs.js"
import { Keys } from "../mapping/keys.js"
import type { ReachedElements } from "../model/reached-elements.js"
import type { CamundaClient, InstanceView } from "../rest/index.js"

const MOST_INSTANCES = 1_000

interface Called {
  readonly instances: readonly InstanceView[]
  readonly truncated: boolean
}

export class ReachedElementsReader {
  constructor(private readonly client: CamundaClient) {}

  async read(instanceId: InstanceId, elementIds: readonly ElementId[]): Promise<ReachedElements> {
    if (!Keys.isKey(instanceId)) {
      return { elementIds: [], called: [], truncated: false }
    }
    const { instances, truncated } = await this.calledFrom(instanceId)
    const keys = [instanceId, ...instances.map(({ key }) => key)]
    const reached = await Promise.all(elementIds.map((id) => this.isReached(keys, id)))
    return {
      elementIds: elementIds.filter((_, index) => reached[index] === true),
      called: ReachedElementsReader.definitionsOf(instances),
      truncated,
    }
  }

  private async calledFrom(root: string): Promise<Called> {
    const instances: InstanceView[] = []
    let level: readonly string[] = [root]
    while (level.length > 0) {
      const room = MOST_INSTANCES - 1 - instances.length
      const { items } = await this.client.instances(
        { parentProcessInstanceKey: { $in: level } },
        { limit: room + 1 },
      )
      instances.push(...items.slice(0, room))
      if (items.length > room) {
        return { instances, truncated: true }
      }
      level = items.map(({ key }) => key)
    }
    return { instances, truncated: false }
  }

  private async isReached(keys: readonly string[], elementId: ElementId): Promise<boolean> {
    const { items } = await this.client.instances(
      { processInstanceKey: { $in: keys }, elementId },
      { limit: 1 },
    )
    return items.length > 0
  }

  private static definitionsOf(instances: readonly InstanceView[]): DefinitionRef[] {
    const definitions = instances.map((instance) => DefinitionRefs.ofInstance(instance))
    return [...new Map(definitions.map((definition) => [definition.id, definition])).values()]
  }
}
