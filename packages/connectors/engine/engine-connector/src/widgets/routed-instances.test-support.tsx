import { useState } from "react"
import type { CockpitView, EngineDialect, ProcessInstancesData } from "../view-models.js"
import { intentToView } from "./nav-core.js"
import { NavProvider } from "./navigation.js"
import { ProcessInstancesView } from "./process-instances/list.js"

type InstancesRoute = Extract<CockpitView, { section: "process-instances" }>

interface RoutedInstancesProps {
  readonly data: ProcessInstancesData | null
  readonly dialect?: EngineDialect
  readonly conditions?: Pick<InstancesRoute, "businessKey" | "variables">
}

/**
 * The instance list of pulse-order on its route, as the cockpit holds it: its conditions are the
 * route's, and a chip or the entry moves the route to the same list on others (`intentToView`).
 */
export function RoutedInstances({ data, dialect = "c7", conditions = {} }: RoutedInstancesProps) {
  const [route, setRoute] = useState<InstancesRoute>({
    section: "process-instances",
    processDefinitionKey: "pulse-order",
    ...conditions,
  })
  return (
    <NavProvider
      value={(intent) => {
        const view = intentToView(intent)
        if (view.section === "process-instances") setRoute(view)
      }}
    >
      <ProcessInstancesView data={data} engine="shop" dialect={dialect} {...route} />
    </NavProvider>
  )
}
