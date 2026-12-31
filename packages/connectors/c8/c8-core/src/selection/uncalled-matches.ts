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

  constructor(
    private readonly runtime: SearchesInstances,
    private readonly filter: InstanceFilter,
  ) {}

  async among(matches: readonly InstanceSummary[], whole: boolean): Promise<InstanceSummary[]> {
    this.add(matches)
    if (!whole) {
      await this.addMatchingCallers()
    }
    return [...this.known.values()].filter(
      ({ parentInstanceId }) => parentInstanceId === undefined || !this.known.has(parentInstanceId),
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
