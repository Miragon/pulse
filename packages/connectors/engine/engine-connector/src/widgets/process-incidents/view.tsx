import { ViewStack } from "@miragon/pulse-widget-shell/widgets"
import type { EngineDialect } from "../../view-models.js"
import type { DefinitionScope } from "./feed.js"
import { ProcessDetailHeader } from "./header.js"
import { ProcessDefinitionKpi } from "./kpi.js"
import { ProcessDefinitionFlow } from "./flow.js"
import { ActivityIncidentList } from "./list.js"

/**
 * THE process-definition view, the cockpit's process-detail route: header, KPI strip,
 * flow and the activity-grouped incident list. Each part brings its own shell and shares one feed
 * (`useDefinitionData`). `focus` only steers the list's no-incidents rendering.
 */
export function ProcessDefinitionView({
  focus,
  title,
  dialect,
  ...scope
}: DefinitionScope & {
  focus?: "incidents"
  title?: string
  /** The engine's dialect: where an incident of the list opens. */
  dialect?: EngineDialect | undefined
}) {
  return (
    <ViewStack>
      <ProcessDetailHeader {...scope} title={title} />
      <ProcessDefinitionKpi {...scope} />
      <ProcessDefinitionFlow {...scope} />
      <ActivityIncidentList
        {...scope}
        emptyVariant={focus === "incidents" ? "siblings" : "note"}
        dialect={dialect}
      />
    </ViewStack>
  )
}
