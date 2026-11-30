import type {
  DefinitionId,
  InstanceId,
  InstanceSummary,
  Page,
  PageCursor,
  ProcessRuntime,
  VariableConditionKind,
} from "@miragon/pulse-engine-core"
import type { InstanceListFilterData, InstanceScopeCode } from "../format/instance-list-data.js"

export type InstanceCountReads = Pick<ProcessRuntime, "countInstances">

export type InstancePageReads = Pick<ProcessRuntime, "searchInstances">

export type InstanceListReads = Pick<
  ProcessRuntime,
  "searchInstances" | "countInstances" | "refusedVariableConditions"
>

export interface InstanceListRequest {
  readonly definitionId: DefinitionId
  readonly filter: InstanceListFilterData
  readonly after?: PageCursor
}

export type EngineInstanceListRequest = Omit<InstanceListRequest, "definitionId">

export type ScopeCountsModel = Readonly<Record<InstanceScopeCode, number>> & {
  readonly atLeast?: readonly InstanceScopeCode[]
}

export interface InstanceListFacts {
  readonly engine: string
  readonly asOf: Date
  readonly definitionId: DefinitionId
  readonly page: Page<InstanceSummary>
  readonly counts: ScopeCountsModel | undefined
  readonly refusedVariableConditions: readonly VariableConditionKind[]
  readonly called?: ReadonlySet<InstanceId>
}

export type EngineInstanceListFacts = Omit<InstanceListFacts, "definitionId">

export interface InstanceListModel {
  readonly engine: string
  readonly asOf: Date
  readonly definitionId: DefinitionId
  readonly rows: readonly InstanceSummary[]
  readonly next: PageCursor | undefined
  readonly part: boolean
  readonly counts: ScopeCountsModel | undefined
  readonly refusedVariableConditions: readonly VariableConditionKind[]
  readonly called?: ReadonlySet<InstanceId>
}

export type EngineInstanceListModel = Omit<InstanceListModel, "definitionId">
