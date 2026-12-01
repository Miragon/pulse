import { ViewStack } from "@miragon/pulse-widget-shell/widgets"
import type { EngineDialect, IncidentsDashboardData } from "../../view-models.js"
import { IncidentsBar } from "./incidents-bar.js"
import { IncidentProcessList } from "./process-list.js"

/**
 * The incidents dashboard, the cockpit's incidents route: its bar over the per-process list, of a
 * Camunda 7 engine or a Camunda 8 cluster (`dialect`, which decides where an activity row opens).
 */
export function IncidentsDashboard({
  data = null,
  engine,
  dialect,
}: {
  data?: IncidentsDashboardData | null
  engine: string
  dialect?: EngineDialect | undefined
}) {
  return (
    <ViewStack>
      <IncidentsBar data={data} engine={engine} />
      <IncidentProcessList data={data} engine={engine} dialect={dialect} />
    </ViewStack>
  )
}
