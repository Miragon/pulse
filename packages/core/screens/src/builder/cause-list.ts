import { IncidentCauses, type IncidentCount, type IncidentFilter } from "@miragon/pulse-engine-core"
import { CauseOrder } from "../format/cause-order.js"
import { CauseScope } from "../format/cause-scope.js"
import { CauseCursor, type CausePlace } from "./cause-cursor.js"
import { CauseFilters } from "./cause-filters.js"
import { CauseGroups } from "./cause-groups.js"
import { CauseHeads } from "./cause-heads.js"
import type {
  CauseFilter,
  CauseHeadModel,
  CauseIncident,
  CauseListFacts,
  CauseListModel,
  CauseListReads,
  CauseListRequest,
  CausePageFacts,
  CauseReadModel,
  CauseTotalsModel,
} from "./cause-list-model.js"
import { CauseRows } from "./cause-rows.js"
import { CauseScans, type ScannedIncidents } from "./cause-scans.js"

export class CauseList {
  static readonly PAGE_SIZE = CauseRows.PAGE_SIZE

  static async read(
    engine: string,
    request: CauseListRequest,
    reads: CauseListReads,
    now: () => Date,
  ): Promise<CauseListModel> {
    const asOf = now()
    const filter = CauseList.scanFilter(request)
    if (request.after !== undefined) {
      const scan = await reads.newestIncidents(filter, request.limit)
      return CauseList.later({ engine, asOf, request, scan })
    }
    const [definitions, scan, atElement] = await Promise.all([
      reads.listDefinitions(),
      reads.newestIncidents(filter, request.limit),
      CauseList.countsAtElement(request) ? CauseList.counted(reads, filter) : undefined,
    ])
    return CauseList.of({ engine, asOf, request, scan, definitions, atElement })
  }

  static scanFilter(request: CauseListRequest): IncidentFilter {
    const pushed = CauseFilters.pushed(request.filter ?? {})
    const place = CauseList.placeOf(request)
    return place === undefined
      ? pushed
      : { ...pushed, createdBefore: CauseCursor.before(place, pushed.createdBefore) }
  }

  static countsAtElement({ filter = {}, after }: CauseListRequest): boolean {
    return after === undefined && CauseFilters.namesCause(filter)
  }

  static of(facts: CauseListFacts): CauseListModel {
    const filter = facts.request.filter ?? {}
    const scanned = CauseScans.of(facts.scan, facts.asOf, facts.request.limit)
    if (facts.request.unread?.includes("noProcessListed") === true) {
      return { ...CauseList.base(facts, scanned), list: undefined }
    }
    const { read, hourAgo, items } = scanned
    const held = CauseList.held(items, filter)
    const heads = CauseHeads.of({ definitions: facts.definitions, held, filter, read, hourAgo })
    const placed = CauseGroups.placed(heads, CauseGroups.of(held, hourAgo), filter)
    return {
      ...CauseList.base(facts, scanned),
      list: {
        heads: placed.heads,
        groups: placed.groups,
        types: [...new Set(items.map((incident) => incident.type))].sort((left, right) =>
          CauseOrder.text(left, right),
        ),
        totals: CauseList.totalsOf(placed.heads, filter, read),
      },
      ...(CauseFilters.namesCause(filter)
        ? { cause: { atElement: facts.atElement, ...CauseList.rows(scanned, filter, undefined) } }
        : {}),
    }
  }

  static later(facts: CausePageFacts): CauseListModel {
    const filter = facts.request.filter ?? {}
    const place = CauseList.placeOf(facts.request)
    const scanned = CauseScans.of(facts.scan, facts.asOf, facts.request.limit)
    return {
      ...CauseList.base(facts, scanned),
      list: undefined,
      cause: CauseList.rows(scanned, filter, place),
    }
  }

  private static counted(
    reads: CauseListReads,
    filter: IncidentFilter,
  ): Promise<IncidentCount | null> {
    return reads.countIncidents(filter).catch(() => null)
  }

  private static placeOf({ filter = {}, after }: CauseListRequest): CausePlace | undefined {
    if (after === undefined) {
      return undefined
    }
    if (!CauseFilters.namesCause(filter)) {
      throw new RangeError("A cursor of a cause's incidents needs its element, type and signature.")
    }
    return CauseCursor.read(after)
  }

  private static base(facts: CausePageFacts, { read }: ScannedIncidents) {
    const { engine, asOf, request } = facts
    return { engine, asOf, filter: request.filter ?? {}, read, unread: request.unread ?? [] }
  }

  private static rows(
    { items, read }: ScannedIncidents,
    filter: CauseFilter,
    place: CausePlace | undefined,
  ) {
    return CauseRows.of({ held: CauseList.held(items, filter), items, read, filter, place })
  }

  private static held(
    items: readonly CauseIncident[],
    { signature }: CauseFilter,
  ): readonly CauseIncident[] {
    return signature === undefined
      ? items
      : items.filter((incident) => IncidentCauses.signature(incident.message) === signature)
  }

  private static totalsOf(
    heads: readonly CauseHeadModel[],
    filter: CauseFilter,
    read: CauseReadModel,
  ): CauseTotalsModel {
    return {
      processes: heads.length,
      incidents: heads.reduce((total, head) => total + head.incidents, 0),
      incidentsAtLeast:
        heads.some((head) => head.incidentsAtLeast) ||
        (CauseScope.narrowsPastProcess(filter) && !read.complete),
      lastHour: heads.reduce((total, head) => total + head.lastHour, 0),
    }
  }
}
