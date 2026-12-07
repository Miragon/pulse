/**
 * The open incidents of an engine (`searchIncidents` and `countIncidents` of the engine contract):
 * the runtime's incidents newest first, paged by offset, root incidents only (one copied up from a
 * called instance is its caller's view of the same failure), each as `root-incidents.ts` makes it
 * one of the contract, with its version, its element and its job. An incident outside any process
 * (a failed job of a batch or of the history cleanup, without element or instance) is no incident
 * of the contract: the engine-wide search passes over it and never fails on it. An id of the filter
 * no engine assigns fails as `misconfigured`. The engine orders by `incidentTimestamp` alone, its
 * one sort key, so incidents raised at the same instant come in any order. A page reads every run
 * of up to 500 such rows whole and orders it by id (`TiedPages`, `src/tied-pages.ts`), so the order
 * is newest first and then by id on every read and across pages; a run counts every row the filter
 * matches at that instant, the copies and the other rows the page drops included. A longer run
 * keeps the engine's order at plain offsets, all but a rest of up to 500 rows after a page's bound,
 * which the next page reads whole and by id. Where the database orders a longer run anew between
 * two requests, its incidents may repeat and about as many be missed, even within one page. A page
 * keeps what becomes an incident of the contract and fills from further windows. A type of the
 * filter is the engine's `incidentType`, asked as it is. An element of the filter is the diagram's:
 * its incidents and those of its multi-instance body, two lists the page merges (`ElementLists`,
 * `element-lists.ts`), each by an `activityId`, with a cursor of its own. A tenant of the filter
 * keeps the incidents whose version is of that tenant: the engine reads one tenant's runs
 * (`tenantIdIn`), and since `GET /incident` takes no `withoutTenantId` (`filters.ts`), those of no
 * tenant are the rows whose version names none, every other row dropped as a copy is and the page
 * filled from further windows; a filter without a tenant, a type or an element sends no new key.
 * A key or a version of the filter may hold letters of any script, as a BPMN id does
 * (`definitionIdOf`).
 *
 * Beyond the contract, `searchWithRows` answers each incident with the engine's row it was read
 * from, and reads, where it names them (`definitionIds`), the versions of one process alone, each
 * as the filter's version, their lists merged (`ElementLists.versionsPage`), the versions the rows
 * name read at once with the first of them a row names.
 *
 * The count walks the search, 500 incidents a page with the versions of the walk read once each,
 * so it counts what the search lists and never a copy: `GET /incident/count` counts the copies too.
 * Past 10 pages it stops, a lower bound of what it read (`atLeast`).
 */

import {
  DefinitionId,
  type Incident,
  type IncidentCount,
  type IncidentFilter,
  type Page,
  type PageCursor,
  type PageRequest,
  type TenantId,
} from "@miragon/pulse-engine-core"
import { multiInstanceBodyOf } from "../multi-instance-body.js"
import { type EnginePort, PAGE_SIZE } from "../port.js"
import { compareText } from "../records.js"
import { queryInput } from "../requests.js"
import { NEWEST_FIRST, tiedIncident } from "../status-incidents.js"
import { type TiedRead, TiedPages } from "../tied-pages.js"
import { compact } from "../util.js"
import type { DefinitionReader } from "./definition-reader.js"
import { ElementLists, type Lists } from "./element-lists.js"
import { definitionIdOf, engineIdOf } from "./engine-ids.js"
import { type IncidentRow, incidentRowsOf } from "./incident-rows.js"
import type { OffsetWindow } from "./offset-paging.js"
import { type IncidentWithRow, incidentWithRowOf, SearchedVersions } from "./root-incidents.js"
import { engineWindowOf } from "./time-windows.js"

/** The most pages of 500 a count walks before it says it is a lower bound. */
const MOST_COUNTED_PAGES = 10

/** The lists of an element's incidents: its own and its multi-instance body's (`listsOf`). */
const ELEMENT_LISTS = 2

/**
 * Whether `after` is a cursor of the incident search of `filter`, which a surface checks a cursor a
 * caller typed by before it reads: without an element a row's offset with its place within the
 * incidents raised at once (`TiedPages`), at an element the places of its list and its body's
 * (`ElementLists`). The search fails any other with a `RangeError`.
 */
export function isIncidentCursor(
  after: string,
  filter: Pick<IncidentFilter, "elementId"> = {},
): boolean {
  return filter.elementId === undefined
    ? TiedPages.isCursor(after)
    : ElementLists.isCursor(after, ELEMENT_LISTS)
}

function optional(value: string | undefined, rule: (value: string) => string): string | undefined {
  return value === undefined ? undefined : rule(value)
}

/** `found` where its version is of the tenant asked for, every one where none is asked for. */
function inTenant(
  found: IncidentWithRow | undefined,
  tenantId: TenantId | null | undefined,
): IncidentWithRow | undefined {
  const kept = tenantId === undefined || found?.incident.definition.tenantId === tenantId
  return kept ? found : undefined
}

/** The newer incident first; incidents raised at once keep their order, by id (`TiedPages`). */
function newerFirst(left: IncidentWithRow, right: IncidentWithRow): number {
  return compareText(right.incident.createdAt, left.incident.createdAt)
}

/** Whether `left` comes before `right`: the newer first, then by id, as `TiedPages` orders a run. */
function precedes(left: IncidentWithRow, right: IncidentWithRow): boolean {
  const newer = newerFirst(left, right)
  return newer === 0 ? compareText(left.incident.id, right.incident.id) < 0 : newer < 0
}

/** Searches and counts the open incidents of an engine over its port. */
export class IncidentSearch {
  constructor(
    private readonly port: EnginePort,
    private readonly definitions: DefinitionReader,
  ) {}

  /** A page of the root incidents `filter` finds, newest first. */
  async search(filter: IncidentFilter, page: PageRequest): Promise<Page<Incident>> {
    const found = await this.searchWithRows(filter, page)
    return { ...found, items: found.items.map(({ incident }) => incident) }
  }

  /**
   * The page of {@link search}, each incident with the engine's row it was read from; where
   * `definitionIds` names the versions of one process, of those alone, each as the filter's version.
   */
  searchWithRows(
    filter: IncidentFilter,
    page: PageRequest,
    definitionIds?: readonly string[],
  ): Promise<Page<IncidentWithRow>> {
    const versions = new SearchedVersions(this.definitions, definitionIds)
    if (definitionIds === undefined) return this.pageOf(filter, page, versions)
    return new ElementLists(precedes).versionsPage(
      definitionIds,
      (definitionId) =>
        this.listsOf({ ...filter, definitionId: DefinitionId(definitionId) }, versions),
      page,
    )
  }

  /** How many root incidents `filter` finds: a walk of its search, a lower bound past 10 pages. */
  async count(filter: IncidentFilter): Promise<IncidentCount> {
    const versions = new SearchedVersions(this.definitions)
    let count = 0
    let after: PageCursor | undefined
    for (let pages = 0; pages < MOST_COUNTED_PAGES; pages += 1) {
      const window = after === undefined ? { limit: PAGE_SIZE } : { limit: PAGE_SIZE, after }
      const page = await this.pageOf(filter, window, versions)
      count += page.items.length
      if (page.next === undefined) return { count }
      after = page.next
    }
    return { count, atLeast: true }
  }

  private async pageOf(
    filter: IncidentFilter,
    page: PageRequest,
    versions: SearchedVersions,
  ): Promise<Page<IncidentWithRow>> {
    if (filter.elementId !== undefined) {
      return new ElementLists(precedes).page(this.listsOf(filter, versions), page)
    }
    const found = await new TiedPages(page).pageOf(this.read(filter, versions))
    return { ...found, items: [...found.items].sort(newerFirst) }
  }

  /** The lists `filter` finds: its element's and its body's, else one. */
  private listsOf(filter: IncidentFilter, versions: SearchedVersions): Lists<IncidentWithRow> {
    const { elementId } = filter
    if (elementId === undefined) return [this.read(filter, versions)]
    return [
      this.read(filter, versions, elementId),
      this.read(filter, versions, multiInstanceBodyOf(elementId)),
    ]
  }

  /** The rows of a window of the incidents `filter` finds at `activityId`, each made the contract's. */
  private read(
    filter: IncidentFilter,
    versions: SearchedVersions,
    activityId?: string,
  ): TiedRead<IncidentWithRow> {
    return async (window) => {
      const rows = await this.rows(filter, window, activityId)
      const definitionsById = await versions.of(rows)
      return rows.map((row) =>
        tiedIncident(row, inTenant(incidentWithRowOf(row, definitionsById), filter.tenantId)),
      )
    }
  }

  private async rows(
    filter: IncidentFilter,
    window: OffsetWindow,
    activityId: string | undefined,
  ): Promise<IncidentRow[]> {
    const raised = engineWindowOf(filter.createdAfter, filter.createdBefore, "exclusive")
    const query = {
      processDefinitionId: optional(filter.definitionId, definitionIdOf),
      processDefinitionKeyIn: optional(filter.bpmnProcessId, definitionIdOf),
      processInstanceId: optional(filter.instanceId, engineIdOf),
      ...compact({
        activityId,
        incidentType: filter.type,
        incidentTimestampAfter: raised.after,
        incidentTimestampBefore: raised.before,
        tenantIdIn: filter.tenantId === null ? undefined : filter.tenantId,
      }),
      ...NEWEST_FIRST,
      firstResult: String(window.firstResult),
      maxResults: String(window.maxResults),
    }
    return incidentRowsOf(await this.port.json("getIncidents", queryInput(query)))
  }
}
