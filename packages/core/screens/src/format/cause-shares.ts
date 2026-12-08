import type {
  CauseGroupData,
  CauseListData,
  CauseProcessData,
  CauseTotalsData,
} from "./cause-list-data.js"
import { CauseScope } from "./cause-scope.js"

export type CauseListPage = CauseListData & {
  readonly totals: CauseTotalsData
  readonly processes: readonly CauseProcessData[]
  readonly groups: readonly CauseGroupData[]
  readonly types: readonly string[]
}

export interface CauseBounds {
  readonly countAtLeast: boolean
  readonly lastHourAtLeast: boolean
}

interface Held {
  readonly head: CauseProcessData
  readonly keys: ReadonlySet<string>
  readonly count: number
  readonly lastHour: number
}

export class CauseShares {
  private constructor(
    private readonly page: CauseListPage,
    private readonly held: ReadonlyMap<string, Held>,
  ) {}

  static of(page: CauseListPage): CauseShares {
    const held = new Map(
      page.processes.map((head) => [CauseShares.processId(head), CauseShares.heldOf(page, head)]),
    )
    return new CauseShares(page, held)
  }

  static processId({
    bpmnProcessId,
    tenantId,
  }: Pick<CauseProcessData, "bpmnProcessId" | "tenantId">): string {
    return JSON.stringify([bpmnProcessId, tenantId ?? null])
  }

  ofAnyProcess(): CauseBounds {
    const narrowed = CauseScope.narrowsPastProcess(this.page.filter)
    return {
      countAtLeast: narrowed && !this.page.read.complete,
      lastHourAtLeast: narrowed && this.page.totals.lastHourAtLeast === true,
    }
  }

  ofCause(id: string, key: string): CauseBounds {
    const held = this.held.get(id)
    if (held === undefined) {
      return this.ofAnyProcess()
    }
    const { head } = held
    const hidden = !held.keys.has(key)
    return {
      countAtLeast: hidden && (!this.page.read.complete || head.read > held.count),
      lastHourAtLeast: hidden && (head.lastHourAtLeast === true || head.lastHour > held.lastHour),
    }
  }

  private static heldOf(page: CauseListPage, head: CauseProcessData): Held {
    const id = CauseShares.processId(head)
    const own = page.groups.filter((group) => CauseShares.processId(group) === id)
    return {
      head,
      keys: new Set(own.map((group) => group.key)),
      count: own.reduce((total, group) => total + group.count, 0),
      lastHour: own.reduce((total, group) => total + group.lastHour, 0),
    }
  }
}
