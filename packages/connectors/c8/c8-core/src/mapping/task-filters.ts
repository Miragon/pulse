import type { TaskFilter } from "@miragon/pulse-engine-core"
import { Present, type SearchFilter } from "../rest/index.js"
import { Keys } from "./keys.js"
import { Tenants } from "./tenants.js"

export class TaskFilters {
  static of(filter: TaskFilter): SearchFilter | undefined {
    const keys = [filter.definitionId, filter.instanceId].filter((key) => key !== undefined)
    if (!keys.every((key) => Keys.isKey(key))) {
      return undefined
    }
    return Present.fields({
      processDefinitionId: filter.bpmnProcessId,
      processDefinitionKey: filter.definitionId,
      processInstanceKey: filter.instanceId,
      elementId: filter.elementId,
      tenantId: Tenants.filterOf(filter.tenantId),
    })
  }
}
