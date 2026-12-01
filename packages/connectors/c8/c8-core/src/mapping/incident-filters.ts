import type { IncidentFilter } from "@miragon/pulse-engine-core"
import { DateWindows } from "./date-windows.js"
import { Keys } from "./keys.js"
import { Tenants } from "./tenants.js"
import { Present, type SearchFilter } from "../rest/index.js"

const CLUSTER_WORD = /^[A-Z][A-Z0-9_]*$/

export class IncidentFilters {
  static of(filter: IncidentFilter): SearchFilter | undefined {
    const keys = [filter.definitionId, filter.instanceId].filter((key) => key !== undefined)
    if (!keys.every((key) => Keys.isKey(key)) || !IncidentFilters.namesAType(filter.type)) {
      return undefined
    }
    return Present.fields({
      processDefinitionId: filter.bpmnProcessId,
      processDefinitionKey: filter.definitionId,
      processInstanceKey: filter.instanceId,
      elementId: filter.elementId,
      errorType: filter.type,
      creationTime: DateWindows.of(filter.createdAfter, filter.createdBefore),
      tenantId: Tenants.filterOf(filter.tenantId),
    })
  }

  static namesAType(type: string | undefined): boolean {
    return type === undefined || CLUSTER_WORD.test(type)
  }
}
