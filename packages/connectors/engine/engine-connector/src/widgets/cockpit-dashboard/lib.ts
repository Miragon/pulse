import type { Count } from "@miragon/pulse-ui"
import type { CockpitDashboardData, DefinitionStat } from "../../view-models.js"

export interface DefinitionRow extends DefinitionStat {
  /** Its open incidents: by type summed, else its count, a lower bound where it is one. */
  totalIncidents: Count
}

/** A process's open incidents: a Camunda 7 engine's by type, a Camunda 8 cluster's counted. */
function incidentsOf({
  incidents,
  incidentCount = 0,
  incidentCountAtLeast,
}: DefinitionStat): Count {
  if (incidents !== null) return incidents.reduce((s, i) => s + i.incidentCount, 0)
  return incidentCountAtLeast === true ? { atLeast: incidentCount } : incidentCount
}

export function buildRows(data: CockpitDashboardData): DefinitionRow[] {
  return data.definitions.map((def) => ({ ...def, totalIncidents: incidentsOf(def) }))
}
