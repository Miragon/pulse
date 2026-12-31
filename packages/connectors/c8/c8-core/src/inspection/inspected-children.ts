import type { CalledInstance } from "@miragon/pulse-engine-core"
import { StateWords } from "../mapping/state-words.js"
import { Present } from "../rest/index.js"
import type { InspectedChild } from "./inspection-view.js"

type ById = ReadonlyMap<string, CalledInstance>

export class InspectedChildren {
  static of(called: readonly CalledInstance[]): InspectedChild[] {
    const byId = new Map(called.map((instance) => [instance.id, instance] as const))
    return called
      .filter(({ state }) => StateWords.runs(state))
      .map((instance) => ({ instance, depth: InspectedChildren.depthOf(instance, byId) }))
      .sort(
        (left, right) =>
          left.depth - right.depth ||
          left.instance.bpmnProcessId.localeCompare(right.instance.bpmnProcessId) ||
          left.instance.id.localeCompare(right.instance.id),
      )
      .map(({ instance }) => ({
        id: instance.id,
        parentId: instance.parentInstanceId,
        key: instance.bpmnProcessId,
        ...Present.fields({ tenantId: instance.tenantId ?? undefined }),
        state: StateWords.of(instance.state),
      }))
  }

  private static depthOf(called: CalledInstance, byId: ById): number {
    const seen = new Set([called.id])
    let parent = byId.get(called.parentInstanceId)
    while (parent !== undefined && !seen.has(parent.id)) {
      seen.add(parent.id)
      parent = byId.get(parent.parentInstanceId)
    }
    return seen.size
  }
}
