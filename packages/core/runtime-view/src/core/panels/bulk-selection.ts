import type { InstanceCount, InstanceId } from "@miragon/pulse-engine-core"
import type { BulkOffer, SelectionView } from "../protocol/index.js"

export const BULK_CAP = 1000

export interface SelectionOffers {
  readonly eligible: string
  readonly matching: InstanceCount
  readonly offers: readonly BulkOffer[]
  readonly migration?: string
  readonly blockedBy?: string
}

export class BulkSelection {
  private ids = new Set<InstanceId>()
  private everyMatching = false
  private refused: InstanceCount | undefined

  toggle(instanceIds: readonly InstanceId[], selected: boolean): void {
    this.everyMatching = false
    this.refused = undefined
    const next = new Set(this.ids)
    for (const id of instanceIds) {
      if (selected) {
        next.add(id)
      } else {
        next.delete(id)
      }
    }
    if (next.size > BULK_CAP) {
      this.refused = { count: next.size }
      return
    }
    this.ids = next
  }

  selectAll(instanceIds: readonly InstanceId[]): void {
    this.ids = new Set(instanceIds.slice(0, BULK_CAP))
    this.everyMatching = true
    this.refused = undefined
  }

  refuse(matching: InstanceCount): void {
    this.refused = matching
  }

  adopt(previous: BulkSelection): void {
    this.ids = new Set(previous.ids)
    this.everyMatching = previous.everyMatching
    this.refused = previous.refused
  }

  clear(): void {
    this.ids = new Set()
    this.everyMatching = false
    this.refused = undefined
  }

  selected(): readonly InstanceId[] {
    return [...this.ids]
  }

  has(instanceId: InstanceId): boolean {
    return this.ids.has(instanceId)
  }

  view(offers: SelectionOffers): SelectionView | undefined {
    if (this.ids.size === 0 && this.refused === undefined) {
      return undefined
    }
    const { matching } = offers
    const overCap = this.refused ?? (matching.count > BULK_CAP ? matching : undefined)
    const whole = matching.atLeast !== true
    const offersMore =
      whole && !this.everyMatching && matching.count > this.ids.size && overCap === undefined
    return {
      count: this.ids.size,
      eligible: offers.eligible,
      allMatching: this.everyMatching && whole,
      cap: BULK_CAP,
      offers: offers.offers,
      ...(offersMore ? { matching: matching.count } : {}),
      ...BulkSelection.overCapOf(overCap),
      ...this.optionalOffers(offers),
    }
  }

  private static overCapOf(
    overCap: InstanceCount | undefined,
  ): Pick<SelectionView, "overCap" | "overCapAtLeast"> {
    if (overCap === undefined) {
      return {}
    }
    return overCap.atLeast === true
      ? { overCap: overCap.count, overCapAtLeast: true }
      : { overCap: overCap.count }
  }

  private optionalOffers(offers: SelectionOffers): Pick<SelectionView, "migration" | "blockedBy"> {
    return {
      ...(offers.migration === undefined ? {} : { migration: offers.migration }),
      ...(offers.blockedBy === undefined ? {} : { blockedBy: offers.blockedBy }),
    }
  }
}
