import type {
  InstanceFilter,
  InstanceId,
  InstanceSummary,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"

export type SearchesInstances = Pick<ProcessRuntime, "searchInstances">

const MOST_CALL_LEVELS = 10

export class UncalledMatches {
  private readonly known = new Map<InstanceId, InstanceSummary>()

  private readonly asked = new Set<InstanceId>()

  private constructor(
    private readonly runtime: SearchesInstances,
    private readonly filter: InstanceFilter,
  ) {}

  static async among(
    runtime: SearchesInstances,
    filter: InstanceFilter,
    matches: readonly InstanceSummary[],
    whole: boolean,
  ): Promise<InstanceSummary[]> {
    const found = new UncalledMatches(runtime, filter)
    found.add(matches)
    if (!whole) {
      await found.addMatchingCallers()
    }
    return [...found.known.values()].filter(
      ({ parentInstanceId }) =>
        parentInstanceId === undefined || !found.known.has(parentInstanceId),
    )
  }

  private add(matches: readonly InstanceSummary[]): void {
    for (const match of matches) {
      if (!this.known.has(match.id)) {
        this.known.set(match.id, match)
      }
    }
  }

  private async addMatchingCallers(): Promise<void> {
    let level: readonly InstanceSummary[] = [...this.known.values()]
    for (let depth = 0; depth < MOST_CALL_LEVELS; depth += 1) {
      const callers = this.unaskedCallersOf(level)
      if (callers.length === 0) {
        return
      }
      const filter = { ...this.filter, instanceIds: callers }
      level = (await this.runtime.searchInstances(filter, { limit: callers.length })).items
      this.add(level)
    }
  }

  private unaskedCallersOf(matches: readonly InstanceSummary[]): InstanceId[] {
    const callers = new Set<InstanceId>()
    for (const { parentInstanceId } of matches) {
      if (parentInstanceId !== undefined && !this.isSettled(parentInstanceId)) {
        callers.add(parentInstanceId)
        this.asked.add(parentInstanceId)
      }
    }
    return [...callers]
  }

  private isSettled(id: InstanceId): boolean {
    return this.known.has(id) || this.asked.has(id)
  }
}
