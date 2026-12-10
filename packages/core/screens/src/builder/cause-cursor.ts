import { IsoTimestamp } from "@miragon/pulse-engine-core"
import { CauseOrder } from "../format/cause-order.js"
import type { CauseIncident } from "./cause-list-model.js"

export interface CausePlace {
  readonly createdAt: IsoTimestamp
  readonly id: string
}

const SEPARATOR = "|"

export class CauseCursor {
  static last(incidents: readonly CauseIncident[]): string | undefined {
    const last = incidents.at(-1)
    return last === undefined ? undefined : `${last.createdAt}${SEPARATOR}${last.id}`
  }

  static read(text: string): CausePlace {
    const at = text.indexOf(SEPARATOR)
    if (at === -1) {
      throw new RangeError(`"${text}" is no cursor of a cause's incidents.`)
    }
    return { createdAt: IsoTimestamp(text.slice(0, at)), id: text.slice(at + 1) }
  }

  static from(createdAt: IsoTimestamp): string {
    return `${createdAt}${SEPARATOR}`
  }

  static through(createdAt: IsoTimestamp): IsoTimestamp {
    return IsoTimestamp(new Date(Date.parse(createdAt) + 1).toISOString())
  }

  static before(place: CausePlace, bound: IsoTimestamp | undefined): IsoTimestamp {
    const through = Date.parse(CauseCursor.through(place.createdAt))
    const before = bound === undefined ? through : Math.min(through, Date.parse(bound))
    return IsoTimestamp(new Date(before).toISOString())
  }

  static follows(incident: CauseIncident, place: CausePlace): boolean {
    const raised = Date.parse(incident.createdAt)
    const placed = Date.parse(place.createdAt)
    return raised < placed || (raised === placed && CauseOrder.text(incident.id, place.id) > 0)
  }

  static beyond(
    incidents: readonly CauseIncident[],
    place: CausePlace | undefined,
  ): CauseIncident[] {
    return incidents.filter(
      (incident) => place === undefined || CauseCursor.follows(incident, place),
    )
  }
}
