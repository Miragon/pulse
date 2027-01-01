import {
  BpmnProcessId,
  type InstanceFilter,
  type InstanceId,
  type InstanceSummary,
  type Page,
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
      readonly callerUnknown?: true
    }

export type InstanceSelected =
  | { readonly kind: "selected"; readonly id: InstanceId; readonly callerUnknown?: true }
  | InstanceNotSelected

interface Doubt {
  readonly callerUnknown?: true
}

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
    let uncalled = await found.among([...running.items, ...ended.items])
    if (uncalled.length === 1 && !whole) {
      const { items, next } = await runtime.searchInstances(filter, MOST_ON_A_PAGE)
      whole = next === undefined
      uncalled = await found.among(items)
    }
    const [first, ...others] = uncalled
    if (first === undefined) {
      return NOT_FOUND
    }
    const doubt = InstanceSelection.doubtOf(found, uncalled)
    if (others.length > 0) {
      return InstanceSelection.ambiguous(uncalled, whole, doubt)
    }
    return whole
      ? { kind: "selected", id: first.id, ...doubt }
      : InstanceSelection.ambiguous(uncalled, false, { unsettled: "one-of-more", ...doubt })
  }

  private static async latest(
    runtime: SearchesInstances,
    filter: InstanceFilter,
  ): Promise<InstanceSelected> {
    const found = new UncalledMatches(runtime, filter)
    let page = await runtime.searchInstances(filter, FIRST_PAGE)
    let uncalled = await found.among(page.items)
    let newest = InstanceSelection.newestOf(page, uncalled)
    if (newest === undefined && page.next !== undefined) {
      page = await runtime.searchInstances(filter, MOST_ON_A_PAGE)
      uncalled = await found.among(page.items)
      newest = InstanceSelection.newestOf(page, uncalled)
    }
    if (newest !== undefined) {
      return { kind: "selected", id: newest.id, ...InstanceSelection.doubtOf(found, [newest]) }
    }
    return uncalled.length === 0
      ? NOT_FOUND
      : InstanceSelection.ambiguous(uncalled, false, { unsettled: "newest-all-called" })
  }

  private static doubtOf(found: UncalledMatches, uncalled: readonly InstanceSummary[]): Doubt {
    return uncalled.some((match) => found.isCallerUnknown(match)) ? { callerUnknown: true } : {}
  }

  private static newestOf(
    { items, next }: Page<InstanceSummary>,
    uncalled: readonly InstanceSummary[],
  ): InstanceSummary | undefined {
    const newest = InstanceCandidates.newestOf(uncalled)
    const isOfAll = next === undefined || items.some(({ id }) => id === newest?.id)
    return isOfAll ? newest : undefined
  }

  private static ambiguous(
    uncalled: readonly InstanceSummary[],
    whole: boolean,
    why: Doubt & { readonly unsettled?: UnsettledSelection },
  ): InstanceNotSelected {
    const candidates = InstanceCandidates.of(uncalled)
    return {
      kind: "selection-ambiguous",
      candidates: candidates.slice(0, LISTED_CANDIDATES),
      more: candidates.length > LISTED_CANDIDATES || !whole,
      ...why,
    }
  }
}
