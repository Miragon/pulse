import type { Incident, IsoTimestamp } from "@miragon/pulse-engine-core"
import { CauseCursor, type CausePlace } from "./cause-cursor.js"
import { CauseFilters } from "./cause-filters.js"
import type { CauseFilter, CauseReadModel, CauseRowsModel } from "./cause-list-model.js"

export interface CauseRowsInput {
  readonly held: readonly Incident[]
  readonly items: readonly Incident[]
  readonly read: CauseReadModel
  readonly filter: CauseFilter
  readonly place: CausePlace | undefined
}

interface CausePage {
  readonly rows: readonly Incident[]
  readonly more: boolean
  readonly beyond: readonly Incident[]
  readonly edge: IsoTimestamp | undefined
}

export class CauseRows {
  static readonly PAGE_SIZE = 50

  static of(input: CauseRowsInput): CauseRowsModel {
    const beyond = CauseCursor.beyond(input.items, input.place)
    const edge = CauseRows.edgeOf(input.read, beyond)
    const text = CauseFilters.searched(input.filter)
    const matching = CauseCursor.beyond(input.held, input.place).filter(
      (incident) =>
        CauseRows.raisedAfter(incident, edge) &&
        CauseFilters.finds(text, [incident.instanceId, incident.id]),
    )
    const rows = matching.slice(0, CauseRows.PAGE_SIZE)
    const page = { rows, more: matching.length > rows.length, beyond, edge }
    return { rows, next: CauseRows.nextOf(input.read, page) }
  }

  private static edgeOf(
    read: CauseReadModel,
    beyond: readonly Incident[],
  ): IsoTimestamp | undefined {
    const oldest = beyond.at(-1)
    if (read.complete || oldest === undefined) {
      return undefined
    }
    const at = Date.parse(oldest.createdAt)
    return beyond.some((incident) => Date.parse(incident.createdAt) > at)
      ? oldest.createdAt
      : undefined
  }

  private static raisedAfter(incident: Incident, edge: IsoTimestamp | undefined): boolean {
    return edge === undefined || Date.parse(incident.createdAt) > Date.parse(edge)
  }

  private static nextOf(read: CauseReadModel, page: CausePage): string | undefined {
    if (page.more) {
      return CauseCursor.last(page.rows)
    }
    if (read.complete) {
      return undefined
    }
    return page.edge === undefined ? CauseCursor.last(page.beyond) : CauseCursor.from(page.edge)
  }
}
