/**
 * The instances of an engine (`searchInstances` and `countInstances` of the engine contract): the
 * history's rows, newest first, paged by offset, each flagged when the runtime holds an open
 * incident for it. "With incident" is the runtime's (`with-incident.ts`): a search with it pages
 * the history's rows of the runtime's ids in the filter's scope, and a count asks the runtime alone
 * when it knows the whole filter. A search without drops the rows the runtime flags and fills its
 * page from further windows (`filling-pages.ts`), flagging every running row of each window; its
 * count is the history's count of the filter minus the history's count of the runtime's ids with
 * one, so it counts what the search lists, never below 0 (`withoutIncidentCount`). However many
 * ids the runtime holds an incident for in the scope, no request to the history carries more than
 * `chunk` of them (`history-chunks.ts`): a count sums the chunks' counts, a page merges their rows.
 * An instance id no engine assigns is dropped before anything is sent (`engineIdsOnly`), as
 * Camunda 8's keys are.
 *
 * The runtime's listing of a scope stops at `LISTED_WITH_INCIDENT_MOST` (5,000, owner decision
 * 2026-11-28, #691), so a search with incident pages the history's rows of the instances it
 * listed, newest first, and where the listing stopped every page of it says it holds a part
 * (`part` of the contract's `Page`). A count the runtime gives whole stays exact (with incident
 * where the runtime knows the filter, one count); a count read from the listing says where the
 * stop bounds it (`atLeast` of the contract's `InstanceCount`): with incident at an element, by a
 * variable or in a time window at least the history's count of those listed; without incident,
 * where the runtime counts more in the scope than its listing reads, at least the history's count
 * of the filter minus that runtime count, which none of the filter's instances can exceed, read
 * without a listing. That runtime count is the whole scope's, so in a time window, which holds
 * fewer, the bound may be `≥ 0`. Instances the filter names are flagged by their ids
 * (`withIncidentAmong`), never looked for in the listing, so its stop cuts none of them.
 *
 * A count by variable conditions reads the history's variables beside its instances, and the
 * history's count reads every row the query finds. A surface that serves many callers caps it
 * (`variableCountMost`, the MCP server at `VARIABLE_COUNT_MOST`): a query that names no instance
 * ids asks first whether it finds more than the cap (`findsMoreThan`), one row past it, and where it
 * does the count is the cap as a lower bound (`atLeast`), with no count sent; else the history's
 * exact count. A query over ids stays exact, bounded by the ids it names.
 */

import {
  InstanceId,
  type InstanceCount,
  type InstanceFilter,
  type InstanceSummary,
  type Page,
  type PageRequest,
} from "@miragon/pulse-engine-core"
import type { EnginePort } from "../port.js"
import { isEngineId } from "./engine-ids.js"
import {
  countWithIncident,
  instancesWithIncident,
  LISTED_WITH_INCIDENT_MOST,
  withIncidentAmong,
} from "../with-incident.js"
import { FillingPages } from "./filling-pages.js"
import { HISTORY_ID_CHUNK } from "./history-chunks.js"
import {
  countHistoricInstances,
  findsMoreThan,
  type HistoricInstanceRow,
  instanceSummaryOf,
  readHistoricInstances,
} from "./historic-instances.js"
import { historicQueryOf, incidentScopeOf, runtimeKnowsWhole } from "./instance-query.js"
import { OffsetPaging, type OffsetWindow } from "./offset-paging.js"
import { versionTenantsOf } from "./version-tenants.js"

/**
 * The most instances a count by variable conditions reads before it is a lower bound, where a
 * surface caps it: as many as the runtime's listing of the instances with an incident holds
 * (`LISTED_WITH_INCIDENT_MOST`), past which a count of a scope is a lower bound already.
 */
export const VARIABLE_COUNT_MOST = LISTED_WITH_INCIDENT_MOST

/**
 * The filter with only the instance ids an engine could have assigned (`isEngineId`): any other
 * names no instance, so it is never sent, and a filter left with none finds nothing without a
 * request (what a reader types into a search, say, which may be a business key).
 */
function engineIdsOnly(filter: InstanceFilter): InstanceFilter {
  const { instanceIds } = filter
  return instanceIds === undefined
    ? filter
    : { ...filter, instanceIds: instanceIds.filter((id) => isEngineId(id)) }
}

/** The rows of `window` to ask for: never more than the ids the filter names. */
function cappedFor(window: OffsetWindow, filter: InstanceFilter): OffsetWindow {
  const most = filter.instanceIds?.length
  return most === undefined ? window : { ...window, maxResults: Math.min(window.maxResults, most) }
}

/** The ids of the rows that still run, the only ones the runtime can hold an incident for. */
function runningIdsOf(rows: readonly HistoricInstanceRow[]): string[] {
  return rows.filter((row) => row.endTime === undefined).map((row) => row.id)
}

/** `count`, a lower bound where `atLeast`: the contract's count. */
function countOf(count: number, atLeast: boolean): InstanceCount {
  return atLeast ? { count, atLeast: true } : { count }
}

/**
 * Whether a filter with incident reads the runtime's listing of its scope: it names no instances
 * and looks at running ones.
 */
function listsTheScope(filter: InstanceFilter): boolean {
  return filter.instanceIds === undefined && filter.lifecycle !== "ended"
}

/** A filter narrowed to the instances with an open incident, and whether the listing stopped. */
interface Scoped {
  readonly filter: InstanceFilter
  /** True when the runtime's listing stopped: the filter's ids are a part of those with one. */
  readonly stopped: boolean
}

/** How many of a filter's instances hold an open incident: exactly, or at most where `atMost`. */
interface WithIncidentPart {
  readonly count: number
  readonly atMost: boolean
}

/**
 * Searches and counts the instances of an engine over its port, at most `chunk` instance ids per
 * request to the history, a count by variable conditions a lower bound past `variableCountMost`
 * where it names one (exact without it).
 */
export class InstanceSearch {
  constructor(
    private readonly port: EnginePort,
    private readonly chunk = HISTORY_ID_CHUNK,
    private readonly variableCountMost?: number,
  ) {}

  /**
   * A page of the instances `filter` finds, newest first; a part (`part`) where the runtime's
   * listing of the instances with incident stopped.
   */
  async search(wanted: InstanceFilter, page: PageRequest): Promise<Page<InstanceSummary>> {
    const filter = engineIdsOnly(wanted)
    const scoped = await this.scopedToIncidents(filter)
    const found = await this.pageOf(filter, scoped.filter, page)
    return scoped.stopped ? { ...found, part: true } : found
  }

  /**
   * How many instances `filter` finds: exact where the runtime counts it whole, a lower bound where
   * it is read from a listing that stopped.
   */
  async count(wanted: InstanceFilter): Promise<InstanceCount> {
    const filter = engineIdsOnly(wanted)
    if (filter.withIncident === false) {
      return this.withoutIncidentCount(filter)
    }
    if (filter.withIncident === true && runtimeKnowsWhole(filter)) {
      return { count: await countWithIncident(this.port, incidentScopeOf(filter)) }
    }
    const scoped = await this.scopedToIncidents(filter)
    const counted = await this.cappedCount(scoped.filter)
    return countOf(counted.count, scoped.stopped || counted.atLeast === true)
  }

  private async pageOf(
    filter: InstanceFilter,
    scoped: InstanceFilter,
    page: PageRequest,
  ): Promise<Page<InstanceSummary>> {
    if (scoped.instanceIds?.length === 0) {
      return { items: [] }
    }
    if (filter.withIncident === false) {
      return this.withoutIncident(scoped, page)
    }
    const paging = new OffsetPaging(page)
    const rows = await readHistoricInstances(
      this.port,
      historicQueryOf(scoped),
      cappedFor(paging.window(), scoped),
      this.chunk,
    )
    const shown = rows.slice(0, page.limit)
    const [withOpenIncident, tenants] = await Promise.all([
      this.idsWithOpenIncident(shown, filter),
      versionTenantsOf(this.port, shown),
    ])
    return paging.pageOf(rows, (pageRows) =>
      pageRows.map((row) => instanceSummaryOf(row, withOpenIncident.has(row.id), tenants)),
    )
  }

  /**
   * The instances of `filter` without an open incident, as the search lists them: the history's
   * instances of the filter minus those of them the runtime holds an open incident for, which the
   * history counts over the runtime's ids in the filter's scope. Never the runtime's own count of
   * those: a history that misses instances the runtime runs (history level NONE keeps none, a level
   * raised from it, a cleanup by removal time at start) counts none of them, so subtracting them
   * would count too few, below 0 at NONE. Both counts read the history, the second over a subset
   * of the first's instances, so it is never the larger unless an instance starts or ends between
   * the two reads; then the count is 0, never below. Where the runtime counts more in the scope
   * than its listing reads, the second is that count, which none of the filter's can exceed, so the
   * count is a lower bound (`withIncidentPart`).
   */
  private async withoutIncidentCount(filter: InstanceFilter): Promise<InstanceCount> {
    const [counted, withIncident] = await Promise.all([
      this.cappedCount(filter),
      this.withIncidentPart(filter),
    ])
    const atLeast = withIncident.atMost || counted.atLeast === true
    return countOf(Math.max(0, counted.count - withIncident.count), atLeast)
  }

  /**
   * How many of the history's instances of `filter` hold an open incident: the history's count of
   * the runtime's ids, those the filter names or the scope's listing. The scope's runtime count
   * comes first, one request: where it finds none, none; where it finds more than the listing
   * reads, at most that many; either way nothing is listed.
   */
  private async withIncidentPart(filter: InstanceFilter): Promise<WithIncidentPart> {
    const withIncident: InstanceFilter = { ...filter, withIncident: true }
    if (listsTheScope(withIncident)) {
      const inScope = await countWithIncident(this.port, incidentScopeOf(filter))
      if (inScope === 0 || inScope > LISTED_WITH_INCIDENT_MOST) {
        return { count: inScope, atMost: inScope > 0 }
      }
    }
    // below the stop the listing holds every instance of the scope the count found
    const scoped = await this.scopedToIncidents(withIncident)
    return { count: await this.historyCount(scoped.filter), atMost: false }
  }

  /**
   * The history's count of `filter`: exact, but for a filter by variable conditions that names no
   * instance ids where the search caps those, which is the cap as a lower bound once the history
   * finds more, with no count sent.
   */
  private async cappedCount(filter: InstanceFilter): Promise<InstanceCount> {
    const most = this.variableCountMost
    const capped =
      most !== undefined && (filter.variables?.length ?? 0) > 0 && filter.instanceIds === undefined
    if (!capped) {
      return { count: await this.historyCount(filter) }
    }
    const query = historicQueryOf(filter)
    if (await findsMoreThan(this.port, query, most)) {
      return { count: most, atLeast: true }
    }
    return { count: await countHistoricInstances(this.port, query, this.chunk) }
  }

  private historyCount(filter: InstanceFilter): Promise<number> {
    return filter.instanceIds?.length === 0
      ? Promise.resolve(0)
      : countHistoricInstances(this.port, historicQueryOf(filter), this.chunk)
  }

  /**
   * `filter` with incident as the history's query takes it: the ids it names that the runtime
   * flags, else the ids of the runtime's listing of its scope, which may stop.
   */
  private async scopedToIncidents(filter: InstanceFilter): Promise<Scoped> {
    if (filter.withIncident !== true || filter.instanceIds?.length === 0) {
      return { filter, stopped: false }
    }
    if (filter.lifecycle === "ended") {
      return { filter: { ...filter, instanceIds: [] }, stopped: false }
    }
    if (filter.instanceIds !== undefined) {
      const failing = await withIncidentAmong(this.port, filter.instanceIds)
      const instanceIds = filter.instanceIds.filter((id) => failing.has(id))
      return { filter: { ...filter, instanceIds }, stopped: false }
    }
    const listing = await instancesWithIncident(this.port, incidentScopeOf(filter))
    const instanceIds = listing.instances.map((instance) => InstanceId(instance.id))
    return { filter: { ...filter, instanceIds }, stopped: listing.stopped }
  }

  /** A full page of the instances without an open incident: the rows the runtime flags drop. */
  private withoutIncident(
    filter: InstanceFilter,
    page: PageRequest,
  ): Promise<Page<InstanceSummary>> {
    const query = historicQueryOf(filter)
    return new FillingPages(page).pageOf(async (window) => {
      const rows = await readHistoricInstances(
        this.port,
        query,
        cappedFor(window, filter),
        this.chunk,
      )
      const [failing, tenants] = await Promise.all([
        withIncidentAmong(this.port, runningIdsOf(rows)),
        versionTenantsOf(this.port, rows),
      ])
      return rows.map((row) =>
        failing.has(row.id) ? undefined : instanceSummaryOf(row, false, tenants),
      )
    })
  }

  private async idsWithOpenIncident(
    rows: readonly HistoricInstanceRow[],
    filter: InstanceFilter,
  ): Promise<ReadonlySet<string>> {
    if (filter.withIncident === true) {
      return new Set(rows.map((row) => row.id))
    }
    return withIncidentAmong(this.port, runningIdsOf(rows))
  }
}
