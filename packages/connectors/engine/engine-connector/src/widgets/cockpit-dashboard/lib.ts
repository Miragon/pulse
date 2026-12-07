import type { Count } from "@miragon/pulse-ui"
import type { CockpitDashboardData, DefinitionStat } from "../../view-models.js"

export interface DefinitionRow extends Omit<DefinitionStat, "failedJobs"> {
  /** Its jobs without retries, a lower bound where a Camunda 8 cluster stopped counting. */
  failedJobs: Count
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

/** A process's jobs without retries, a lower bound where it is one; unknown where unread. */
function failedJobsOf({ failedJobs, failedJobsAtLeast }: DefinitionStat): Count {
  return failedJobsAtLeast ? { atLeast: failedJobs ?? 0 } : failedJobs
}

export function buildRows(data: CockpitDashboardData): DefinitionRow[] {
  return data.definitions.map((def) => ({
    ...def,
    failedJobs: failedJobsOf(def),
    totalIncidents: incidentsOf(def),
  }))
}
