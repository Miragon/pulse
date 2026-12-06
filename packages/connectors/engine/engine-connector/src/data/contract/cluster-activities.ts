/**
 * The incidents per activity of a Camunda 8 cluster's process (#767, slice C7), the groups of the
 * cockpit's process view (`ProcessIncidentsData.activities`) that slice C4 left null: each element
 * where an open incident of the process was raised, as Camunda 7 groups its own (D2).
 *
 * - An element's count is its counts per element's (`engine_activity_counts`, which the view's
 *   diagram draws): the incidents raised there, summed over the versions that run something. A
 *   call activity counts its own alone, never the incidents of the instances it called, which count
 *   in the called process (D2); a cluster copies none.
 * - A container the cluster left undivided (B1) holds its own and its called instances' incidents
 *   together. Its own are then counted as its group's rows count them (`raisedCount`): the first
 *   page of the process's incidents raised at the element, in its tenant (C6's filters), where it
 *   is whole, else the contract's count beside it, a lower bound where the cluster stopped
 *   counting; where it raised none, the container is no group, since every incident it held is a
 *   called instance's.
 *   The caller keeps that count on a floor (cluster-process.ts).
 * - A group's message, its newest and its first incident come from the cluster's scan of the key,
 *   the newest 1,000 at most (cluster-incident-scan.ts): the first only where the scan holds every
 *   incident of the group.
 *
 * Null where the counts per element were not read for the process alone (C4's rule), or where a
 * container's count fails: then no group can be told, never a list that drops one.
 */

import {
  BpmnProcessId,
  ElementId,
  type Incident,
  type IncidentCount,
  type IncidentFilter,
  type Page,
  type ProcessRuntime,
  TenantId,
} from "@miragon/pulse-engine-core"
import type { ProcessElementRow, ProcessIncidentsActivity } from "../../view-models.js"
import type { ClusterIncidentScan } from "../cluster-incident-scan.js"
import { truncateMessage } from "../../lib/mcp/failure-text.js"

/** The process the groups are of: its key, and its tenant where it has one. */
export interface ActivityProcess {
  readonly key: string
  readonly tenantId: string | null
}

/** An element's open incidents raised there, a lower bound where so flagged. */
interface Raised {
  readonly row: ProcessElementRow
  readonly count: IncidentCount
}

/** The process's incidents raised at `elementId`, in its tenant, none for none (C6's filter, B7's). */
export function raisedAtFilter(process: ActivityProcess, elementId: string): IncidentFilter {
  return {
    bpmnProcessId: BpmnProcessId(process.key),
    elementId: ElementId(elementId),
    tenantId: process.tenantId === null ? null : TenantId(process.tenantId),
  }
}

/** The rows of a group's first page, as its widget asks (`engine_activity_incidents_data`). */
export const ACTIVITY_INCIDENTS_PAGE = 10

/**
 * The contract's count read beside `rows` the cluster holds more of (a page with a cursor, a cut
 * scan): as read where it passes them, a lower bound where the cluster stopped counting. A count no
 * greater than the rows lags behind them (two moments of its export): the bound is then the rows',
 * as one (`≥ rows + 1`), never a number neither read gave.
 */
export function pastRows(rows: number, counted: IncidentCount): IncidentCount {
  return counted.count > rows ? counted : { count: rows + 1, atLeast: true }
}

/**
 * A first page's total, as its rows count it: the rows where the page holds them all, else the
 * contract's count beside them (`count`), past the rows its cursor says continue (`pastRows`).
 */
export async function firstPageTotal(
  page: Page<Incident>,
  count: () => Promise<IncidentCount>,
): Promise<IncidentCount> {
  if (page.next === undefined) return { count: page.items.length }
  return pastRows(page.items.length, await count())
}

/**
 * The open incidents of `process` raised at `elementId`, as the first page of its group's rows
 * counts them (`firstPageTotal`), so a whole group's count is its rows.
 */
export async function raisedCount(
  runtime: ProcessRuntime,
  process: ActivityProcess,
  elementId: string,
): Promise<IncidentCount> {
  const filter = raisedAtFilter(process, elementId)
  const page = await runtime.searchIncidents(filter, { limit: ACTIVITY_INCIDENTS_PAGE })
  return firstPageTotal(page, () => runtime.countIncidents(filter))
}

/** An undivided container's own open incidents, by its element (`raisedCount` on a floor). */
export type OwnCount = (elementId: string) => Promise<IncidentCount>

/** What `row` raised itself: its count, or an undivided container's own (`ownOf`). */
async function raisedAt(ownOf: OwnCount, row: ProcessElementRow): Promise<Raised> {
  if (row.undivided !== true) return { row, count: { count: row.incidents } }
  return { row, count: await ownOf(row.activityId) }
}

/** A group's facts from the scan: its message, its newest and, where whole, its first incident. */
function factsOf(scanned: readonly Incident[], whole: boolean) {
  return {
    representativeMessage: truncateMessage(scanned[0]?.message ?? null),
    firstSeen: whole ? (scanned.at(-1)?.createdAt ?? null) : null,
    latestIncident: scanned[0]?.createdAt ?? null,
  }
}

/** A group of `raised`, its facts from the scan's incidents raised at its element. */
function groupOf(
  { row, count }: Raised,
  scan: ClusterIncidentScan | null,
  scanned: readonly Incident[],
) {
  const at = scanned.filter(({ elementId }) => elementId === row.activityId)
  const exact = count.atLeast !== true
  const whole = scan !== null && exact && (!scan.truncated || at.length >= count.count)
  return {
    activityId: row.activityId,
    activityName: row.activityName,
    ...factsOf(at, whole),
    incidentCount: count.count,
    ...(exact ? {} : { incidentCountAtLeast: true as const }),
  } satisfies ProcessIncidentsActivity
}

/**
 * The incidents per activity from the process's counts per element (`rows`, null where unread), an
 * undivided container's own by `ownOf`, and the key's scan of its incidents (`scanned`, the
 * process's own of them), the most first.
 */
export async function clusterActivitiesOf(
  ownOf: OwnCount,
  rows: readonly ProcessElementRow[] | null,
  scan: { readonly read: ClusterIncidentScan | null; readonly scanned: readonly Incident[] },
): Promise<ProcessIncidentsActivity[] | null> {
  if (rows === null) return null
  const holding = rows.filter(({ incidents }) => incidents > 0)
  const raised = await Promise.all(holding.map((row) => raisedAt(ownOf, row)))
  return raised
    .filter(({ count }) => count.count > 0)
    .map((one) => groupOf(one, scan.read, scan.scanned))
    .sort((left, right) => right.incidentCount - left.incidentCount)
}
