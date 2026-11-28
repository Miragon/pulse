import type { InstanceList, InstanceView } from "../../core/protocol/index.js"
import type { TabItem } from "../components/tabs.js"
import type { InstanceTab } from "../host/ui-state-store.js"

export class InstanceTabs {
  static of(view: InstanceView): readonly TabItem<InstanceTab>[] {
    const tab = (id: InstanceTab, label: string, count: number, list: InstanceList) => ({
      id,
      label,
      count,
      atLeast: view.cut.includes(list),
    })
    return [
      tab("history", "History", view.path.length, "path"),
      tab("incidents", "Incidents", view.incidents.length, "incidents"),
      tab("waiting", "Waiting", view.waitStates.length, "waits"),
      tab("variables", "Variables", view.variables.length, "variables"),
    ]
  }
}
