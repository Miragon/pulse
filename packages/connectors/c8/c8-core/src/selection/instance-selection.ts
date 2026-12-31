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
const MOST_MATCHES = 1_000
const FIRST_PAGE = { limit: LISTED_CANDIDATES + 1 }
const MOST_ON_A_PAGE = { limit: MOST_MATCHES }
const NOT_FOUND = { kind: "selection-not-found" } as const

export class InstanceSelection {
  static readonly MOST_MATCHES = MOST_MATCHES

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
    const [running, ended] = await Promise.all([
      runtime.searchInstances({ ...filter, lifecycle: "running" }, FIRST_PAGE),
      runtime.searchInstances({ ...filter, lifecycle: "ended" }, FIRST_PAGE),
    ])
    const found = new UncalledMatches(runtime, filter)
    let whole = running.next === undefined && ended.next === undefined
    let uncalled = await found.among([...running.items, ...ended.items], whole)
    if (uncalled.length === 1 && !whole) {
      const { items, next } = await runtime.searchInstances(filter, MOST_ON_A_PAGE)
      whole = next === undefined
      uncalled = await found.among(items, whole)
    }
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
    const found = new UncalledMatches(runtime, filter)
    let page = await runtime.searchInstances(filter, FIRST_PAGE)
    let uncalled = await found.among(page.items, page.next === undefined)
    let newest = InstanceSelection.firstOf(page.items, uncalled)
    if (newest === undefined && page.next !== undefined) {
      page = await runtime.searchInstances(filter, MOST_ON_A_PAGE)
      uncalled = await found.among(page.items, page.next === undefined)
      newest = InstanceSelection.firstOf(page.items, uncalled)
    }
    if (newest !== undefined) {
      return { kind: "selected", id: newest.id }
    }
    return uncalled.length === 0
      ? NOT_FOUND
      : InstanceSelection.ambiguous(uncalled, false, "newest-all-called")
  }

  private static firstOf(
    matches: readonly InstanceSummary[],
    uncalled: readonly InstanceSummary[],
  ): InstanceSummary | undefined {
    const ids = new Set(uncalled.map(({ id }) => id))
    return matches.find(({ id }) => ids.has(id))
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
