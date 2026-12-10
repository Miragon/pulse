/**
 * A page of an activity's open incidents on a Camunda 8 cluster (`engine_activity_incidents_data`,
 * #767 slice C7), the rows of a group of the cockpit's process view, in the view model of Camunda
 * 7's (activity-incidents-data.ts), whose builder stays as it was. The rows are the contract's
 * search of the process's incidents raised at the element (C6's filters, in the process's tenant,
 * the one the view names, else the one the key names: `listedProcessOf`, on its floor), newest
 * first, paged by the cluster's cursor (`after`, its `next`): a
 * cluster copies no incident, so every row is a root incident raised there, never a called
 * instance's at a call activity (D2).
 *
 * The first page counts as a group's own count of an undivided container does (`firstPageTotal`):
 * the rows where it holds them all, else the contract's count of the same filter, a lower bound
 * where the cluster stopped counting (`totalCountAtLeast`), and where that count lags behind the
 * page (no greater than its rows), the rows and one more as a lower bound; a later page counts
 * none, since a list's total is its first page's. A row
 * shows its instance by its business key where the cluster gives one (enrichment); its remedy is
 * the contract's retry where the retry takes the incident (`clusterRecovery`, #842 S6), else none,
 * and it links into no engine's web app, since the server knows no address of its own of one. A
 * process the cluster has no version of is
 * refused with the screens' code (`UNKNOWN_PROCESS`), never a page of zeros.
 */

import {
  type Incident,
  type IncidentCount,
  InstanceId,
  type Page,
  PageCursor,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { ActivityIncidentsPageArgs } from "../../feed-contracts.js"
import { clusterRecovery } from "../../lib/engine/cluster-recovery.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { ActivityIncidentsData, IncidentInstance } from "../../view-models.js"
import { listedProcessOf } from "../screens/listed-process.js"
import { ACTIVITY_INCIDENTS_PAGE, firstPageTotal, raisedAtFilter } from "./cluster-activities.js"
import { enrichment } from "./enrichment.js"

/** The first page's total (`firstPageTotal`), a lower bound as one; a later page's none. */
async function totalOf(
  read: { readonly after: string | undefined; readonly page: Page<Incident> },
  count: () => Promise<IncidentCount>,
): Promise<{ totalCount: number | null; totalCountAtLeast?: true }> {
  const { after, page } = read
  if (after !== undefined) return { totalCount: null }
  const total = await firstPageTotal(page, count)
  return total.atLeast === true
    ? { totalCount: total.count, totalCountAtLeast: true }
    : { totalCount: total.count }
}

/** The business key of each row's instance, where the cluster gives one (enrichment). */
async function businessKeysOf(
  runtime: ProcessRuntime,
  incidents: readonly Incident[],
): Promise<ReadonlyMap<string, string>> {
  const ids = [...new Set(incidents.map(({ instanceId }) => instanceId))]
  if (ids.length === 0) return new Map()
  const page = await enrichment(
    runtime.searchInstances({ instanceIds: ids.map(InstanceId) }, { limit: ids.length }),
    { part: false },
  )
  return new Map(
    (page?.items ?? []).flatMap(({ id, businessKey }) =>
      businessKey === undefined ? [] : [[id, businessKey] as const],
    ),
  )
}

/** A row of the group: the incident as the cockpit's incident row, with its remedy and no link. */
function rowOf(incident: Incident, keys: ReadonlyMap<string, string>): IncidentInstance {
  return {
    id: incident.id,
    processInstanceId: incident.instanceId,
    businessKey: keys.get(incident.instanceId) ?? null,
    incidentType: incident.type,
    incidentMessage: incident.message,
    incidentTimestamp: incident.createdAt,
    activityId: incident.elementId,
    // The group names the activity.
    activityName: null,
    recovery: clusterRecovery(incident),
    cockpitInstanceUrl: null,
  }
}

/** A page of the activity's open incidents on the cluster `engine`, by its cursor, and its total. */
export async function buildClusterActivityIncidentsData(
  engine: ResolvedContractEngine,
  args: ActivityIncidentsPageArgs,
): Promise<ActivityIncidentsData> {
  const runtime = runtimeOf(engine)
  // Primary: a process the cluster has no version of is refused, as on the screens.
  const listed = await listedProcessOf(engine, runtime, {
    process: args.processDefinitionKey,
    tenantId: args.tenantId,
    after: args.after,
  })
  const filter = raisedAtFilter(
    { key: listed.bpmnProcessId, tenantId: listed.tenantId },
    args.activityId,
  )
  const limit = args.maxResults ?? ACTIVITY_INCIDENTS_PAGE
  // Primary: the rows and their total fail the call, never a page of zeros.
  const page = await runtime.searchIncidents(
    filter,
    args.after === undefined ? { limit } : { limit, after: PageCursor(args.after) },
  )
  const [total, keys] = await Promise.all([
    totalOf({ after: args.after, page }, () => runtime.countIncidents(filter)),
    businessKeysOf(runtime, page.items),
  ])
  return {
    processDefinitionKey: args.processDefinitionKey,
    ...(listed.tenantId === null ? {} : { tenantId: listed.tenantId }),
    activityId: args.activityId,
    incidents: page.items.map((incident) => rowOf(incident, keys)),
    ...total,
    next: page.next ?? null,
    engineId: engine.engineId,
  }
}
