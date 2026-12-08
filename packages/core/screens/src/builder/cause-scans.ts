import type { Incident } from "@miragon/pulse-engine-core"
import { CauseOrder } from "../format/cause-order.js"
import { CauseCursor } from "./cause-cursor.js"
import type { CauseReadModel, IncidentScan } from "./cause-list-model.js"

export interface ScannedIncidents {
  readonly items: readonly Incident[]
  readonly read: CauseReadModel
  readonly hourAgo: number
}

export class CauseScans {
  static readonly HOUR_MS = 3_600_000

  static of(scan: IncidentScan, asOf: Date, limit: number): ScannedIncidents {
    const items = [...new Map(scan.items.map((incident) => [incident.id, incident])).values()].sort(
      (left, right) => CauseScans.newer(left, right),
    )
    const hourAgo = asOf.getTime() - CauseScans.HOUR_MS
    const oldest = items.at(-1)
    const complete = !scan.truncated
    return {
      items,
      hourAgo,
      read: {
        limit,
        incidents: items.length,
        complete,
        olderBefore:
          complete || oldest === undefined ? undefined : CauseCursor.through(oldest.createdAt),
        lastHourExact: complete || (oldest !== undefined && Date.parse(oldest.createdAt) < hourAgo),
      },
    }
  }

  static newer(left: Incident, right: Incident): number {
    return (
      Date.parse(right.createdAt) - Date.parse(left.createdAt) || CauseOrder.text(left.id, right.id)
    )
  }

  static within(incident: Incident, hourAgo: number): boolean {
    return Date.parse(incident.createdAt) >= hourAgo
  }
}
