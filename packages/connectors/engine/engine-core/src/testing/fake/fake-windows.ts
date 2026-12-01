import type { IsoTimestamp } from "../../model/ids.js"
import type { IncidentFilter, InstanceFilter } from "../../model/queries.js"
import type { Incident, InstanceSummary } from "../../model/read-models.js"

export class FakeWindows {
  static holdsInstance(summary: InstanceSummary, filter: InstanceFilter): boolean {
    return (
      FakeWindows.holds(summary.startedAt, filter.startedAfter, filter.startedBefore) &&
      FakeWindows.holds(summary.endedAt, filter.endedAfter, filter.endedBefore)
    )
  }

  static holdsIncident(incident: Incident, filter: IncidentFilter): boolean {
    return FakeWindows.holds(incident.createdAt, filter.createdAfter, filter.createdBefore)
  }

  private static holds(
    at: IsoTimestamp | undefined,
    after: IsoTimestamp | undefined,
    before: IsoTimestamp | undefined,
  ): boolean {
    if (after === undefined && before === undefined) {
      return true
    }
    if (at === undefined) {
      return false
    }
    const instant = Date.parse(at)
    return (
      (after === undefined || instant >= Date.parse(after)) &&
      (before === undefined || instant < Date.parse(before))
    )
  }
}
