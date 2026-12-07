import type { ElementId } from "@miragon/pulse-engine-core"
import type { JobFilter } from "../model/jobs.js"
import { Keys } from "./keys.js"
import { Tenants } from "./tenants.js"
import { Present, type SearchFilter } from "../rest/index.js"

const ENDED = "ERROR_THROWN"
const WITHOUT_RETRIES = { $lte: 0 }
const NONE = { $exists: false }

export class JobFilters {
  static of(filter: JobFilter): SearchFilter | undefined {
    const keys = [filter.definitionId, filter.instanceId].filter((key) => key !== undefined)
    if (!keys.every((key) => Keys.isKey(key))) {
      return undefined
    }
    return JobFilters.openOf(
      Present.fields({
        processDefinitionId: filter.bpmnProcessId,
        processDefinitionKey: filter.definitionId,
        processInstanceKey: filter.instanceId,
        elementId: JobFilters.elementOf(filter.elementId),
        tenantId: Tenants.filterOf(filter.tenantId),
        retries: filter.withoutRetries === true ? WITHOUT_RETRIES : undefined,
      }),
    )
  }

  static openOf(scope: SearchFilter): SearchFilter {
    return { endTime: NONE, state: { $neq: ENDED }, ...scope }
  }

  private static elementOf(
    elementId: ElementId | null | undefined,
  ): ElementId | typeof NONE | undefined {
    return elementId === null ? NONE : elementId
  }
}
