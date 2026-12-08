import type { CauseFilterData } from "./cause-list-data.js"

type PastProcess = Pick<CauseFilterData, "elementId" | "type" | "signature" | "before">

export class CauseScope {
  static namesProcess({ bpmnProcessId }: Pick<CauseFilterData, "bpmnProcessId">): boolean {
    return bpmnProcessId !== undefined
  }

  static narrowsPastProcess({ elementId, type, signature, before }: PastProcess): boolean {
    return [elementId, type, signature, before].some((field) => field !== undefined)
  }
}
