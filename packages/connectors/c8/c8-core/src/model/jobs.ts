import type { ElementId, JobFilter as ContractJobFilter } from "@miragon/pulse-engine-core"

export interface JobFilter extends Omit<ContractJobFilter, "elementId"> {
  readonly elementId?: ElementId | null
}
