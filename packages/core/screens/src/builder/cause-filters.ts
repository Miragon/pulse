import type { BpmnProcessId, IncidentFilter, TenantId } from "@miragon/pulse-engine-core"
import type { CauseFilter } from "./cause-list-model.js"
import { Fields } from "./present.js"

export interface CauseProcess {
  readonly bpmnProcessId: BpmnProcessId
  readonly tenantId: TenantId | null
}

export class CauseFilters {
  static pushed(filter: CauseFilter): IncidentFilter {
    const { bpmnProcessId, tenantId, elementId, type, before } = filter
    return Fields.present({ bpmnProcessId, tenantId, elementId, type, createdBefore: before })
  }

  static namesCause({ elementId, type, signature }: CauseFilter): boolean {
    return [elementId, type, signature].every((field) => field !== undefined)
  }

  static holds({ bpmnProcessId, tenantId }: CauseFilter, process: CauseProcess): boolean {
    return (
      (bpmnProcessId === undefined || process.bpmnProcessId === bpmnProcessId) &&
      (tenantId === undefined || process.tenantId === tenantId)
    )
  }

  static processId({ bpmnProcessId, tenantId }: CauseProcess): string {
    return JSON.stringify([bpmnProcessId, tenantId])
  }

  static searched({ search }: CauseFilter): string {
    return search?.trim().toLowerCase() ?? ""
  }

  static finds(text: string, fields: readonly (string | null | undefined)[]): boolean {
    return fields.some((field) => (field ?? "").toLowerCase().includes(text))
  }
}
