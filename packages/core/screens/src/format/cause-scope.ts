import type { CauseFilterData } from "./cause-list-data.js"

type PastProcess = Pick<CauseFilterData, "elementId" | "type" | "signature" | "before">

type NamedCause = Pick<CauseFilterData, "elementId" | "type" | "signature">

type Field = string | null | undefined

interface SearchedProcess {
  readonly bpmnProcessId: string
  readonly name?: Field
  readonly tenantId?: Field
}

export class CauseScope {
  static namesProcess({ bpmnProcessId }: Pick<CauseFilterData, "bpmnProcessId">): boolean {
    return bpmnProcessId !== undefined
  }

  static narrowsPastProcess({ elementId, type, signature, before }: PastProcess): boolean {
    return [elementId, type, signature, before].some((field) => field !== undefined)
  }

  static namesCause({ elementId, type, signature }: NamedCause): boolean {
    return [elementId, type, signature].every((field) => field !== undefined)
  }

  static searched({ search }: Pick<CauseFilterData, "search">): string {
    return search?.trim().toLowerCase() ?? ""
  }

  static finds(text: string, fields: readonly Field[]): boolean {
    return fields.some((field) => (field ?? "").toLowerCase().includes(text))
  }

  static findsProcess(text: string, { bpmnProcessId, name, tenantId }: SearchedProcess): boolean {
    return CauseScope.finds(text, [bpmnProcessId, name, tenantId])
  }
}
