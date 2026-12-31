import {
  BpmnProcessId,
  type InstanceFilter,
  type InstanceId,
  type InstanceSummary,
} from "@miragon/pulse-engine-core"
import { Present } from "../rest/index.js"
import { type InstanceCandidate, InstanceCandidates } from "./instance-candidates.js"
import { type SearchesInstances, UncalledMatches } from "./uncalled-matches.js"

export interface InstanceSelectionAsk {
  readonly businessKey?: string
  readonly bpmnProcessId?: string
  readonly latest?: boolean
}

export type UnsettledSelection = "one-of-more" | "newest-all-called"

export type InstanceNotSelected =
  | { readonly kind: "selection-not-found" }
  | {
      readonly kind: "selection-ambiguous"
      readonly candidates: readonly InstanceCandidate[]
      readonly more: boolean
      readonly unsettled?: UnsettledSelection
    }

export type InstanceSelected =
  { readonly kind: "selected"; readonly id: InstanceId } | InstanceNotSelected

const LISTED_CANDIDATES = 10
const NOT_FOUND = { kind: "selection-not-found" } as const

export class InstanceSelection {
  static readonly MATCHES = LISTED_CANDIDATES + 1

  static async of(
    runtime: SearchesInstances,
    asked: InstanceSelectionAsk,
  ): Promise<InstanceSelected> {
    const filter = InstanceSelection.filterOf(asked)
    if (Object.keys(filter).length === 0) {
      return NOT_FOUND
    }
    return asked.latest === true
      ? InstanceSelection.latest(runtime, filter)
      : InstanceSelection.only(runtime, filter)
  }

  private static filterOf({ businessKey, bpmnProcessId }: InstanceSelectionAsk): InstanceFilter {
    return Present.fields({
      businessKey,
      bpmnProcessId: bpmnProcessId === undefined ? undefined : BpmnProcessId(bpmnProcessId),
    })
  }

  private static async only(
    runtime: SearchesInstances,
    filter: InstanceFilter,
  ): Promise<InstanceSelected> {
    const page = { limit: InstanceSelection.MATCHES }
    const [running, ended] = await Promise.all([
      runtime.searchInstances({ ...filter, lifecycle: "running" }, page),
      runtime.searchInstances({ ...filter, lifecycle: "ended" }, page),
    ])
    const whole = running.next === undefined && ended.next === undefined
    const matches = [...running.items, ...ended.items]
    const uncalled = await UncalledMatches.among(runtime, filter, matches, whole)
    const [first, ...others] = uncalled
    if (first === undefined) {
      return NOT_FOUND
    }
    if (others.length > 0) {
      return InstanceSelection.ambiguous(uncalled, whole)
    }
    return whole
      ? { kind: "selected", id: first.id }
      : InstanceSelection.ambiguous(uncalled, false, "one-of-more")
  }

  private static async latest(
    runtime: SearchesInstances,
    filter: InstanceFilter,
  ): Promise<InstanceSelected> {
    const { items, next } = await runtime.searchInstances(filter, {
      limit: InstanceSelection.MATCHES,
    })
    const uncalled = await UncalledMatches.among(runtime, filter, items, next === undefined)
    const ids = new Set(uncalled.map(({ id }) => id))
    const newest = items.find(({ id }) => ids.has(id))
    if (newest !== undefined) {
      return { kind: "selected", id: newest.id }
    }
    return uncalled.length === 0
      ? NOT_FOUND
      : InstanceSelection.ambiguous(uncalled, false, "newest-all-called")
  }

  private static ambiguous(
    uncalled: readonly InstanceSummary[],
    whole: boolean,
    unsettled?: UnsettledSelection,
  ): InstanceNotSelected {
    const candidates = InstanceCandidates.of(uncalled)
    return {
      kind: "selection-ambiguous",
      candidates: candidates.slice(0, LISTED_CANDIDATES),
      more: candidates.length > LISTED_CANDIDATES || !whole,
      ...Present.fields({ unsettled }),
    }
  }
}
