import type { Client } from "@miragon/pulse-c7-client"
import {
  earliestEngineDate,
  engineDateMillis,
  engineTime,
  incidentRecovery,
  latestEngineDate,
  mapLimit,
  PARALLEL,
  rootIdOfCopy,
} from "@miragon/pulse-c7-core"
import { getIncident, getIncidents, getProcessInstances } from "@miragon/pulse-c7-client/sdk"
import type { IncidentInstance, IncidentRootCause } from "../view-models.js"
import type { EngineProvider } from "../engine-provider.js"
import { buildInstanceCockpitUrl } from "../lib/engine/cockpit-url.js"
import { elementNameIn, fetchNamesByDefinition } from "./definition-info.js"
import { INCIDENT_SCAN_LIMIT, optional, rowsOf } from "./engine-reads.js"

/**
 * The newest {@link INCIDENT_SCAN_LIMIT} open incidents: enrichment only, and a
 * fact the scan cannot vouch for is `null`, never a count over a capped page.
 */

/** Carries the definition id, not the key: resolve it via `resolveDefinitionKeys`. */
export interface IncidentRow {
  id: string
  processDefinitionId: string
  processInstanceId: string
  incidentType: string
  activityId: string
  incidentMessage: string | null
  incidentTimestamp: string
  configuration: string | null
  /** The incident a call activity's copy copies; its own id on a root (`isRootIncident`). */
  rootCauseIncidentId?: string | null
}

export interface IncidentScan {
  rows: IncidentRow[]
  /** The engine returned fewer than the limit. */
  complete: boolean
}

export async function scanIncidents(
  client: Client,
  filter: {
    processDefinitionKeyIn?: string
    processDefinitionId?: string
    incidentType?: string
    /** The runs of one tenant, by the run's tenant (a version's, or one a provider gave). */
    tenantIdIn?: string
  },
): Promise<IncidentScan> {
  const rows = rowsOf<IncidentRow>(
    await getIncidents({
      client,
      query: {
        ...filter,
        maxResults: INCIDENT_SCAN_LIMIT,
        sortBy: "incidentTimestamp",
        sortOrder: "desc",
      },
    }),
  )
  return { rows, complete: rows.length < INCIDENT_SCAN_LIMIT }
}

/** The newer of two incidents first, by instant (the engine's offsets may differ), then by id. */
function newestFirst(left: IncidentRow, right: IncidentRow): number {
  const time = (row: IncidentRow) => engineTime(row.incidentTimestamp) ?? 0
  return time(right) - time(left) || left.id.localeCompare(right.id)
}

/**
 * The scans of the parts of one whole (its versions, or a version number's in each tenant) as one,
 * merged newest first, `INCIDENT_SCAN_LIMIT` at most; complete where each part's read holds every
 * one of its incidents and they fit the limit.
 */
export function mergedScans(scans: readonly IncidentScan[]): IncidentScan {
  const rows = scans.flatMap((scan) => scan.rows).sort(newestFirst)
  return {
    rows: rows.slice(0, INCIDENT_SCAN_LIMIT),
    complete: scans.every((scan) => scan.complete) && rows.length <= INCIDENT_SCAN_LIMIT,
  }
}

export function groupBy<T>(rows: T[], by: (r: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const r of rows) {
    const k = by(r)
    const list = map.get(k) ?? []
    list.push(r)
    map.set(k, list)
  }
  return map
}

export function isOnOrAfter(timestamp: string | null | undefined, cutoffMs: number): boolean {
  const ms = engineDateMillis(timestamp)
  return ms !== null && ms >= cutoffMs
}

export interface ScanFacts {
  representativeMessage: string | null
  /** Exact whenever the group appears in the scan (newest first). */
  latestIncident: string | null
  firstSeen: string | null
}

/**
 * `fullyScanned` must be decided against an exact count, never the scan's
 * completeness: a complete scan whose rows a view cannot attribute must not vouch.
 */
export function scanFacts(groupRows: IncidentRow[], options: { fullyScanned: boolean }): ScanFacts {
  const timestamps = groupRows.map((r) => r.incidentTimestamp)
  return {
    representativeMessage: groupRows[0]?.incidentMessage ?? null,
    latestIncident: latestEngineDate(timestamps),
    firstSeen: options.fullyScanned ? earliestEngineDate(timestamps) : null,
  }
}

/** ONE read for the page; propagates, so enrichment callers wrap it in `optional(...)`. */
export async function fetchBusinessKeys(
  client: Client,
  instanceIds: Iterable<string | null | undefined>,
): Promise<Map<string, string | null>> {
  const ids = [...new Set([...instanceIds].filter((id): id is string => !!id))]
  if (ids.length === 0) return new Map()
  const rows = rowsOf<{ id?: string | null; businessKey?: string | null }>(
    await getProcessInstances({
      client,
      query: { processInstanceIds: ids.join(","), maxResults: ids.length },
    }),
  )
  return new Map(
    rows
      .filter((row): row is { id: string; businessKey?: string | null } => !!row.id)
      .map((row) => [row.id, row.businessKey ?? null]),
  )
}

/** At most this many root incidents per page: past it a copy shows no root, as an unread one. */
export const ROOT_CAUSE_READS = 25

interface RawRootIncident {
  id?: string | null
  processDefinitionId?: string | null
  processInstanceId?: string | null
  activityId?: string | null
  incidentMessage?: string | null
}

/** A root incident the engine answered with its id and its instance. */
type RootIncident = RawRootIncident & { id: string; processInstanceId: string }

/**
 * ENRICHMENT, a page's copies (a call activity's copy of a called instance's incident, which holds
 * no message of its own): each root incident once, by its id, since the engine filters incidents by
 * one id only (at most {@link ROOT_CAUSE_READS}, {@link PARALLEL} at a time). Keyed by the copy's
 * id; a copy whose root is unread is left out, so its message shows "—", never a guess; a failed
 * read misses a part of the build over `client` (`optional`).
 */
export async function fetchRootIncidents(
  client: Client,
  rows: ReadonlyArray<{ id?: string | null; rootCauseIncidentId?: string | null }>,
): Promise<Map<string, RootIncident>> {
  const copies = rows.flatMap((row) => {
    const rootId = rootIdOfCopy(row)
    return row.id && rootId !== undefined ? [{ id: row.id, rootId }] : []
  })
  const rootIds = [...new Set(copies.map((copy) => copy.rootId))].slice(0, ROOT_CAUSE_READS)
  const read = await mapLimit(rootIds, PARALLEL, (id) =>
    optional(getIncident({ client, path: { id } }) as Promise<RawRootIncident>, client),
  )
  const roots = read.filter((root): root is RootIncident => !!root?.id && !!root.processInstanceId)
  const byRoot = new Map(roots.map((root) => [root.id, root]))
  return new Map(
    copies.flatMap((copy) => {
      const root = byRoot.get(copy.rootId)
      return root ? [[copy.id, root] as const] : []
    }),
  )
}

/** The root incidents of a page's copies (`fetchRootIncidents`), each element's name its diagram's. */
export async function fetchRootCauses(
  client: Client,
  rows: Parameters<typeof fetchRootIncidents>[1],
): Promise<Map<string, IncidentRootCause>> {
  const roots = [...(await fetchRootIncidents(client, rows))]
  const names = await fetchNamesByDefinition(
    client,
    roots.map(([, root]) => root.processDefinitionId),
  )
  return new Map(
    roots.map(([copyId, root]): [string, IncidentRootCause] => [
      copyId,
      {
        incidentId: root.id,
        message: root.incidentMessage || null,
        activityId: root.activityId ?? "",
        activityName: elementNameIn(names, root.processDefinitionId, root.activityId),
        processInstanceId: root.processInstanceId,
      },
    ]),
  )
}

export interface IncidentLinkContext {
  baseUrl: string
  cockpitUrl?: string
  provider: EngineProvider
  processDefinitionKey: string
}

/** A row with the number of the version it was raised in, as that version's read by id names it. */
export interface VersionedIncidentRow extends IncidentRow {
  version: number
}

/**
 * The cockpit link uses the view's key (a bare definition id names none) and the row's OWN
 * version, not the key's latest: the number the page's read of its versions by id gave (#348), so
 * a bare id links to its version too.
 */
export function toIncidentInstance(
  r: VersionedIncidentRow,
  ctx: IncidentLinkContext,
  businessKeys?: Map<string, string | null> | null,
  activityName: string | null = null,
): IncidentInstance {
  return {
    id: r.id,
    processInstanceId: r.processInstanceId,
    businessKey: businessKeys?.get(r.processInstanceId) ?? null,
    incidentType: r.incidentType,
    incidentMessage: r.incidentMessage ?? null,
    incidentTimestamp: r.incidentTimestamp,
    activityId: r.activityId,
    activityName,
    recovery: incidentRecovery(r),
    cockpitInstanceUrl: buildInstanceCockpitUrl(
      ctx,
      {
        key: ctx.processDefinitionKey,
        version: r.version,
        definitionId: r.processDefinitionId,
        instanceId: r.processInstanceId,
      },
      // Drill-in from an incident list: the operator is debugging failures.
      { tab: "incidents" },
    ),
    rootIncidentId: rootIdOfCopy(r) ?? null,
  }
}
