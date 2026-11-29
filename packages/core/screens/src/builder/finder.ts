import { InstanceId, type InstanceSummary } from "@miragon/pulse-engine-core"
import { HistoryGaps, type HistoryGapData } from "../format/history-gaps.js"
import type {
  FindFacts,
  FinderGapReads,
  FinderReads,
  FinderRunningReads,
  FinderSearchReads,
  FindModel,
  FindSearch,
  RunningFinds,
} from "./finder-model.js"

interface ByBusinessKey {
  readonly hits: readonly InstanceSummary[]
  readonly more: boolean
  readonly fromRuntime: boolean
}

export class Finder {
  static readonly MOST = 20

  static async read(
    engine: string,
    text: string,
    reads: FinderReads,
    now: () => Date,
  ): Promise<FindModel> {
    Finder.check(text)
    const [searched, historyGap] = await Promise.all([
      Finder.search(text, reads, now),
      Finder.historyGap(reads).then(
        (gap) => gap ?? undefined,
        () => undefined,
      ),
    ])
    const running = historyGap === undefined ? undefined : await Finder.running(text, reads)
    return Finder.of({
      engine,
      ...searched,
      historyGap,
      ...(running === undefined ? {} : { running }),
    })
  }

  static async search(
    text: string,
    reads: FinderSearchReads,
    now: () => Date,
  ): Promise<FindSearch> {
    Finder.check(text)
    const asOf = now()
    const [byId, byBusinessKey] = await Promise.all([
      reads.searchInstances({ instanceIds: [InstanceId(text)] }, { limit: 1 }),
      reads.searchInstances({ businessKey: text }, { limit: Finder.MOST }),
    ])
    return { asOf, byId, byBusinessKey }
  }

  static async historyGap(reads: FinderGapReads): Promise<HistoryGapData | null> {
    const definitions = await reads.listDefinitions()
    const counted = await reads.countInstances({})
    const running = definitions.reduce((total, summary) => total + summary.running, 0)
    return HistoryGaps.between(running, counted.count, counted.atLeast === true) ?? null
  }

  static async running(
    text: string,
    reads: Partial<FinderRunningReads>,
  ): Promise<RunningFinds | undefined> {
    Finder.check(text)
    return reads.findRunning === undefined ? undefined : reads.findRunning(text, Finder.MOST)
  }

  static of(facts: FindFacts): FindModel {
    const { engine, asOf, historyGap, running } = facts
    const byId = Finder.once([...facts.byId.items, ...(running?.byId ?? [])])
    const ids = new Set(byId.map((hit) => hit.id))
    const byKey = Finder.byBusinessKey(facts)
    const listed = byKey.hits.slice(0, Finder.MOST)
    const roots = listed.filter((hit) => hit.parentInstanceId === undefined)
    const called = listed.filter((hit) => hit.parentInstanceId !== undefined && !ids.has(hit.id))
    return {
      engine,
      asOf,
      hits: Finder.once([...byId, ...roots, ...called]),
      called: new Set(called.map((hit) => hit.id)),
      cut: byKey.more || byKey.hits.length > Finder.MOST,
      ...(historyGap === undefined ? {} : { historyGap }),
      searchedRuntime: running !== undefined,
      ...(byKey.fromRuntime ? { runtimeHits: true } : {}),
    }
  }

  private static byBusinessKey({ byBusinessKey, running }: FindFacts): ByBusinessKey {
    const held = new Set(byBusinessKey.items.map((hit) => hit.id))
    const added = (running?.byBusinessKey ?? []).filter((hit) => !held.has(hit.id))
    const runtimeCut = running?.cut === true
    return {
      hits: Finder.once([...byBusinessKey.items, ...added]),
      more: byBusinessKey.next !== undefined || runtimeCut,
      fromRuntime: added.length > 0 || runtimeCut,
    }
  }

  private static once(hits: readonly InstanceSummary[]): InstanceSummary[] {
    const seen = new Set<string>()
    return hits.filter((hit) => {
      const first = !seen.has(hit.id)
      seen.add(hit.id)
      return first
    })
  }

  private static check(text: string): void {
    if (text.trim() === "") {
      throw new RangeError("An instance is found by its id or its business key, never by no text")
    }
  }
}
