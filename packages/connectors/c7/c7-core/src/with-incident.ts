/**
 * "With incident" on the Camunda 7 REST API family, the one reading of every surface (owner
 * decision 2026-11-14; `COUNT_TERMS` of @miragon/pulse-ui: the instances that have an open
 * incident): an instance the runtime holds an open incident for, now. The runtime's
 * process-instance query answers it with `withIncident` (`ACT_RU_INCIDENT`) alike on every history
 * level, and an incident of a called instance flags its caller too, since the engine copies it up
 * the call chain. The history's incident filters (`withIncidents` and `incidentStatus` of the
 * historic process instances, the historic incidents) read `ACT_HI_INCIDENT`, which only history
 * level FULL writes: below it they find nothing (measured at AUDIT on Operaton 2.1.5 and CIB seven
 * 2.2.0), so no surface counts "with incident" from them, and a reading only the history gives (an
 * incident that was resolved, an instance that had one) asks `unrecordedIncidents` before it
 * answers "none".
 *
 * A list of processes or of a process's versions counts "with incident" per version over these
 * reads in the runtime entry (`withIncidentPerVersion`, runtime/with-incident-per-version.ts).
 *
 * The listing of a scope's instances with an open incident (`instancesWithIncident`) stops at
 * `LISTED_WITH_INCIDENT_MOST` (owner decision 2026-11-28, #691): reading on costs a request per
 * 500 instances, and paging it would not help, since the runtime's query sorts them only by id,
 * key, version, tenant and business key and filters no time, while a list shows the newest first.
 * A listing that holds that many says it stopped, and whatever is read from it is a part: a count
 * of it is a lower bound.
 */

import { type EnginePort, PAGE_SIZE, pageQuery, type Query } from "./port.js"
import { countOf, type Rec, records, str } from "./records.js"
import { listByIds, queryInput } from "./requests.js"

/** The runtime's process-instance filter of "with incident" (`getProcessInstances`, its count). */
export const WITH_INCIDENT = { withIncident: "true" } as const

/**
 * The same filter in its typed form, as a search body (`queryProcessInstances`, its count) or the
 * SDK's typed query carries it: `{ withIncident: true }` for a true flag, else nothing, since the
 * engine ignores a false one (HTTP 200, every instance).
 */
export function withIncidentBody(flag: boolean | undefined): { readonly withIncident?: true } {
  return flag === true ? { withIncident: true } : {}
}

/** The order the instances of a scope are paged in, so no page repeats or skips one. */
const BY_ID = { sortBy: "instanceId", sortOrder: "asc" } as const

/**
 * Where to look for instances with an open incident: a version, a process (its key, of one tenant's
 * runs where `tenantId` names one, null for those of none, as `tenantQuery` reads them), a business
 * key, each matched exactly as the historic process instances match it; none of them is the whole
 * engine.
 */
export interface IncidentScope {
  readonly processDefinitionId?: string
  readonly processDefinitionKey?: string
  readonly tenantId?: string | null
  readonly businessKey?: string
}

/** The runs of the scope's tenant, as `tenantQuery` names them in a port's query; none unnamed. */
function tenantOf(tenantId: string | null | undefined): Query {
  if (tenantId === undefined) return {}
  return tenantId === null ? { withoutTenantId: "true" } : { tenantIdIn: tenantId }
}

/** An instance with an open incident and the version it runs on. */
export interface InstanceWithIncident {
  readonly id: string
  readonly definitionId: string
}

function scopeQuery(scope: IncidentScope): Query {
  return {
    ...WITH_INCIDENT,
    ...tenantOf(scope.tenantId),
    ...(scope.processDefinitionId === undefined
      ? {}
      : { processDefinitionId: scope.processDefinitionId }),
    ...(scope.processDefinitionKey === undefined
      ? {}
      : { processDefinitionKey: scope.processDefinitionKey }),
    ...(scope.businessKey === undefined ? {} : { businessKey: scope.businessKey }),
  }
}

function idsOf(items: readonly Rec[]): string[] {
  return items.flatMap((item) => str(item, "id") ?? [])
}

/** The id and the version of each listed instance, once. */
function instancesOf(items: readonly Rec[]): InstanceWithIncident[] {
  const byId = new Map<string, InstanceWithIncident>()
  for (const item of items) {
    const id = str(item, "id")
    const definitionId = str(item, "definitionId")
    if (id !== undefined && definitionId !== undefined) byId.set(id, { id, definitionId })
  }
  return [...byId.values()]
}

/** The runtime's listing of the instances with an open incident in `scope`, in the order it pages. */
export function withIncidentListing(scope: IncidentScope): Query {
  return { ...scopeQuery(scope), ...BY_ID }
}

/**
 * The most instances with an open incident one listing of a scope reads: ten pages of 500, ten
 * requests (owner decision 2026-11-28, #691).
 */
export const LISTED_WITH_INCIDENT_MOST = 10 * PAGE_SIZE

/** The instances with an open incident in a scope as one listing read them. */
export interface WithIncidentListing {
  /** The id and the version of each listed instance, once; at most `LISTED_WITH_INCIDENT_MOST`. */
  readonly instances: readonly InstanceWithIncident[]
  /** True when the listing stopped at its most: the scope holds at least as many, maybe more. */
  readonly stopped: boolean
}

/**
 * The instances with an open incident in `scope`, page by page of 500 in the runtime's order (by
 * id) until a page holds fewer or the listing holds `LISTED_WITH_INCIDENT_MOST`, where it stops:
 * the id and the version of each, once, and whether it stopped.
 */
export async function instancesWithIncident(
  port: EnginePort,
  scope: IncidentScope,
): Promise<WithIncidentListing> {
  const listing = withIncidentListing(scope)
  const rows: Rec[] = []
  for (;;) {
    const query = pageQuery(listing, rows.length, PAGE_SIZE)
    const page = records(await port.json("getProcessInstances", queryInput(query)))
    rows.push(...page)
    // a page of a different size is the last one (shorter, or the engine ignored the paging)
    if (page.length !== PAGE_SIZE || rows.length >= LISTED_WITH_INCIDENT_MOST) {
      const stopped = rows.length >= LISTED_WITH_INCIDENT_MOST
      return { instances: instancesOf(rows.slice(0, LISTED_WITH_INCIDENT_MOST)), stopped }
    }
  }
}

/** How many instances hold an open incident in `scope`, in one count. */
export async function countWithIncident(port: EnginePort, scope: IncidentScope): Promise<number> {
  return countOf(await port.json("getProcessInstancesCount", queryInput(scopeQuery(scope))))
}

/** Which of `ids` hold an open incident (the flag of a listed instance), 50 ids per request. */
export async function withIncidentAmong(
  port: EnginePort,
  ids: readonly string[],
): Promise<Set<string>> {
  const request = { operationId: "getProcessInstances", key: "processInstanceIds", ids }
  return new Set(idsOf(await listByIds(port, { ...request, query: WITH_INCIDENT })))
}

/** Per version (definition id), how many of `instances` hold an open incident: its "with incident". */
export function withIncidentByVersion(
  instances: readonly InstanceWithIncident[],
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { definitionId } of instances) {
    counts.set(definitionId, (counts.get(definitionId) ?? 0) + 1)
  }
  return counts
}

/**
 * Per version, how many of the rows of the runtime's listing of instances with an open incident
 * (`withIncidentListing`) run on it, each instance once; a row without its id or version is none.
 */
export function withIncidentOfListed(rows: readonly unknown[]): Map<string, number> {
  return withIncidentByVersion(instancesOf(records(rows)))
}

/**
 * The open incidents the history did not record: the runtime's open incidents when the history
 * holds none of them open, else 0. More than 0 means the engine keeps no incident history (history
 * level below FULL), so a history query by incident finds nothing whatever it asks; 0 while the
 * runtime holds none, since the two cannot be told apart then.
 */
export async function unrecordedIncidents(port: EnginePort): Promise<number> {
  const [open, recorded] = await Promise.all([
    port.json("getIncidentsCount", queryInput({})).then(countOf),
    port.list("getHistoricIncidents", { open: "true" }, 1),
  ])
  return recorded.items.length > 0 ? 0 : open
}
