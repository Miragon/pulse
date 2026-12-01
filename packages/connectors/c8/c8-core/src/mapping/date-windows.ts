import { IsoTimestamp, type InstanceFilter } from "@miragon/pulse-engine-core"
import { Present } from "../rest/index.js"

export interface DateRange {
  readonly $gte?: string
  readonly $lt?: string
}

export class DateWindows {
  static of(
    after: IsoTimestamp | undefined,
    before: IsoTimestamp | undefined,
  ): DateRange | undefined {
    if (after === undefined && before === undefined) {
      return undefined
    }
    return Present.fields({
      $gte: after === undefined ? undefined : IsoTimestamp(after),
      $lt: before === undefined ? undefined : IsoTimestamp(before),
    })
  }

  static inFilter(filter: InstanceFilter): boolean {
    return (
      DateWindows.of(filter.startedAfter, filter.startedBefore) !== undefined ||
      DateWindows.of(filter.endedAfter, filter.endedBefore) !== undefined
    )
  }
}
