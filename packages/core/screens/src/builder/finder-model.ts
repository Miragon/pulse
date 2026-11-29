import type { InstanceSummary, Page, ProcessRuntime } from "@miragon/pulse-engine-core"
import type { HistoryGapData } from "../format/history-gaps.js"

export type FinderSearchReads = Pick<ProcessRuntime, "searchInstances">

export type FinderGapReads = Pick<ProcessRuntime, "countInstances" | "listDefinitions">

export interface RunningFinds {
  readonly byId: readonly InstanceSummary[]
  readonly byBusinessKey: readonly InstanceSummary[]
  readonly cut: boolean
}

export interface FinderRunningReads {
  findRunning(text: string, most: number): Promise<RunningFinds>
}

export type FinderReads = FinderSearchReads & FinderGapReads & Partial<FinderRunningReads>

export interface FindSearch {
  readonly asOf: Date
  readonly byId: Page<InstanceSummary>
  readonly byBusinessKey: Page<InstanceSummary>
}

export interface FindFacts extends FindSearch {
  readonly engine: string
  readonly historyGap: HistoryGapData | undefined
  readonly running?: RunningFinds
}

export interface FindModel {
  readonly engine: string
  readonly asOf: Date
  readonly hits: readonly InstanceSummary[]
  readonly called?: ReadonlySet<string>
  readonly cut: boolean
  readonly historyGap?: HistoryGapData
  readonly searchedRuntime?: boolean
  readonly runtimeHits?: boolean
}
