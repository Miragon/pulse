import type { EngineDialect } from "../../view-models.js"
import { routeServes } from "../../view-models.dialects.js"
import type { NavIntent } from "../navigation.js"

/**
 * An incident a row opens: its id, the instance that holds it, and the names each place's crumb
 * shows: the incident's (its element's) and the instance's (its business key).
 */
export interface IncidentRef {
  readonly incidentId: string
  readonly processInstanceId: string
  readonly activityName?: string | null | undefined
  readonly businessKey?: string | null | undefined
}

/** A crumb's name where there is one. */
const labelled = (name: string | null | undefined) => (name ? { label: name } : {})

/**
 * Where an incident of an engine of `dialect` opens: the cockpit's incident view where it reads the
 * engine (`ROUTE_DIALECTS`, Camunda 7's), else the instance that holds it with the incident in
 * focus, which a Camunda 8 cluster never copies to a caller (#767 C7), as a board's drill opens it.
 * The route table decides what that place shows: the instance view where its route reads the
 * engine, else the gate that names the views that do.
 */
export function incidentPlaceOf(
  incident: IncidentRef,
  dialect: EngineDialect | undefined,
): NavIntent {
  return routeServes("incident-detail", dialect)
    ? {
        type: "incident-detail",
        incidentId: incident.incidentId,
        ...labelled(incident.activityName),
      }
    : {
        type: "instance-detail",
        processInstanceId: incident.processInstanceId,
        incidentId: incident.incidentId,
        ...labelled(incident.businessKey),
      }
}
