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

  private readonly shownCallers = new Set<InstanceId>()

  constructor(
    private readonly runtime: SearchesInstances,
    private readonly filter: InstanceFilter,
  ) {}

  async among(matches: readonly InstanceSummary[]): Promise<InstanceSummary[]> {
    this.add(matches)
    await this.addMatchingCallers()
    return [...this.known.values()].filter(
      ({ parentInstanceId }) => parentInstanceId === undefined || !this.known.has(parentInstanceId),
    )
  }

  isCallerUnknown({ parentInstanceId }: InstanceSummary): boolean {
    return parentInstanceId !== undefined && !this.shownCallers.has(parentInstanceId)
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
      const page = { limit: callers.length }
      const { items } = await this.runtime.searchInstances({ instanceIds: callers }, page)
      items.forEach(({ id }) => this.shownCallers.add(id))
      level = items.filter((caller) => this.matches(caller))
      this.add(level)
    }
  }

  private matches({ businessKey, definition }: InstanceSummary): boolean {
    const { filter } = this
    return (
      (filter.businessKey === undefined || filter.businessKey === businessKey) &&
      (filter.bpmnProcessId === undefined || filter.bpmnProcessId === definition.bpmnProcessId)
    )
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
