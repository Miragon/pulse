import { TableEmptyState } from "@miragon/pulse-ui"
import type { InstanceDetailData } from "../../view-models.js"
import { IncidentTable } from "../process-incidents/incident-table.js"
import type { IncidentRecoveryState } from "../process-incidents/use-incident-recovery.js"
import { useNav } from "../navigation.js"
import { useT } from "../../messages/use-t.js"

type Incidents = InstanceDetailData["incidents"]

/** Whether `incident` is the root incident `focus` names: its own, or the one its copy stands for. */
const names = (incident: Incidents[number], focus: string) =>
  incident.id === focus || incident.rootIncidentId === focus

/** The incidents with the one in focus first, as the drill that named it opened them. */
function focusedFirst(incidents: Incidents, focus: string | undefined): Incidents {
  if (focus === undefined) return incidents
  return [
    ...incidents.filter((incident) => names(incident, focus)),
    ...incidents.filter((incident) => !names(incident, focus)),
  ]
}

/** Whether the incident `focus` names is among `incidents`. */
export const holdsFocus = (incidents: Incidents, focus: string | undefined) =>
  focus !== undefined && incidents.some((incident) => names(incident, focus))

/**
 * The instance's incidents, the one in focus first (`focus`, a board's drill onto a Camunda 8
 * cluster's incident). A row opens its incident where the cockpit's incident view reads the engine
 * (`opens`); on a cluster it opens nothing, its message whole in its disclosure and its called
 * instance a link of its own.
 */
export function IncidentsTab({
  incidents,
  recovery,
  engine,
  focus,
  opens = true,
}: {
  incidents: Incidents
  recovery: IncidentRecoveryState
  engine?: string
  focus?: string
  opens?: boolean
}) {
  const t = useT()
  const go = useNav()
  if ((incidents ?? []).length === 0) {
    // Nothing wrong is neutral: the kit's empty note, as the variables' empty tab.
    return <TableEmptyState>{t("instanceDetail.noIncidents")}</TableEmptyState>
  }
  return (
    <IncidentTable
      incidents={focusedFirst(incidents ?? [], focus)}
      recovery={recovery}
      onAnalyze={
        opens
          ? ({ incidentId, label }) =>
              go({ type: "incident-detail", incidentId, label: label ?? undefined })
          : undefined
      }
      subject="element"
      engine={engine}
    />
  )
}
