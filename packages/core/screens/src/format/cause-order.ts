import { ProcessOrder, type ProcessRank } from "./process-order.js"

export interface CauseHeadRank {
  readonly bpmnProcessId: string
  readonly tenantId?: string | null | undefined
  readonly name?: string | undefined
  readonly running?: number | undefined
  readonly withIncident?: number | undefined
  readonly incidents: number
  readonly lastHour: number
}

export interface CauseRank {
  readonly lastHour: number
  readonly count: number
  readonly newestAt: string
  readonly key: string
}

export class CauseOrder {
  static readonly CAUSES = 10
  static readonly CAUSES_OF_ONE_PROCESS = 500

  static shownBy(ofOneProcess: boolean): (held: number) => number {
    if (!ofOneProcess) {
      return (held) => Math.min(held, CauseOrder.CAUSES)
    }
    let left = CauseOrder.CAUSES_OF_ONE_PROCESS
    return (held) => {
      const shown = Math.min(held, left)
      left -= shown
      return shown
    }
  }

  static processes(left: CauseHeadRank, right: CauseHeadRank): number {
    return (
      right.lastHour - left.lastHour ||
      right.incidents - left.incidents ||
      ProcessOrder.compare(CauseOrder.rankOf(left), CauseOrder.rankOf(right))
    )
  }

  static causes(left: CauseRank, right: CauseRank): number {
    return (
      right.lastHour - left.lastHour ||
      right.count - left.count ||
      Date.parse(right.newestAt) - Date.parse(left.newestAt) ||
      CauseOrder.text(left.key, right.key)
    )
  }

  static text(left: string, right: string): number {
    return left.localeCompare(right, "en")
  }

  private static rankOf(head: CauseHeadRank): ProcessRank {
    const { bpmnProcessId, tenantId, name, running = 0, withIncident = 0 } = head
    return { bpmnProcessId, tenantId, name, running, withIncident }
  }
}
