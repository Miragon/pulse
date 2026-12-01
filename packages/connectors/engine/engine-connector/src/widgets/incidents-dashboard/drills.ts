import type { Count } from "@miragon/pulse-ui"
import type {
  EngineDialect,
  IncidentsDashboardActivity,
  IncidentsDashboardProcess,
} from "../../view-models.js"
import { routeServes } from "../../view-models.dialects.js"
import type { NavIntent } from "../navigation.js"

/** A card's open incidents as a figure: a lower bound (`≥ n`) where a cluster stopped counting. */
export function incidentCountOf({
  incidentCount,
  incidentCountAtLeast,
}: IncidentsDashboardProcess): Count {
  return incidentCountAtLeast === true ? { atLeast: incidentCount } : incidentCount
}

/** What a card opens: its process, its key in its tenant, its incidents in focus. */
export function processIncidentsOf(process: IncidentsDashboardProcess): NavIntent {
  return {
    type: "process-incidents",
    processDefinitionKey: process.processDefinitionKey,
    ...(process.tenantId === undefined ? {} : { tenantId: process.tenantId }),
    label: process.processDefinitionName ?? undefined,
  }
}

/**
 * What an activity row of a card opens: its failure cluster, the cause view, where that view reads
 * the engine's `dialect` (`ROUTE_DIALECTS`); else (a Camunda 8 cluster until its causes are read,
 * #767 C7) its process with its incidents in focus, which the web app's process screen shows.
 */
export function activityIntentOf(
  process: IncidentsDashboardProcess,
  activity: IncidentsDashboardActivity,
  dialect: EngineDialect | undefined,
): NavIntent {
  return routeServes("cluster-detail", dialect)
    ? {
        type: "cluster-detail",
        activityId: activity.activityId,
        incidentType: activity.incidentType,
        label: activity.activityName ?? undefined,
      }
    : processIncidentsOf(process)
}
