import { ElementId, InstanceId, IsoTimestamp } from "@miragon/pulse-engine-core"
import type { OpenTask, TaskId } from "../model/tasks.js"
import { Present, type UserTaskRowView } from "../rest/index.js"
import { DefinitionRefs } from "./definition-refs.js"

export class OpenTasks {
  static of(view: UserTaskRowView): OpenTask {
    return {
      id: view.key as TaskId,
      instanceId: InstanceId(view.instanceKey),
      definition: DefinitionRefs.ofInstance(view),
      elementId: ElementId(view.elementId),
      createdAt: IsoTimestamp(view.createdAt),
      ...Present.fields({
        elementName: view.name,
        assignee: view.assignee,
        dueAt: OpenTasks.timestamp(view.dueDate),
        followUpAt: OpenTasks.timestamp(view.followUpDate),
        priority: view.priority,
      }),
    }
  }

  private static timestamp(value: string | undefined): IsoTimestamp | undefined {
    return value === undefined ? undefined : IsoTimestamp(value)
  }
}
