import type { OpenTask } from "@miragon/pulse-engine-core"
import type {
  TaskListData,
  TaskRowData,
  TaskScopeData,
  TaskTotalsData,
} from "../format/task-list-data.js"
import { DefinitionJson } from "./definition-json.js"
import { Fields } from "./present.js"
import type { TaskListModel, TaskScope } from "./task-list-model.js"

export class TaskListJson {
  static of(model: TaskListModel): TaskListData {
    return {
      engine: model.engine,
      asOf: model.asOf.toISOString(),
      scope: TaskListJson.scope(model.scope),
      totals: TaskListJson.totals(model),
      rows: model.rows.map((task) => TaskListJson.row(task)),
      next: model.next ?? null,
      ...(model.part ? { part: true as const } : {}),
    }
  }

  private static scope(scope: TaskScope): TaskScopeData {
    const { bpmnProcessId, tenantId, definitionId, instanceId, elementId } = scope
    return Fields.present({ bpmnProcessId, tenantId, definitionId, instanceId, elementId })
  }

  private static totals({ count }: TaskListModel): TaskTotalsData {
    return {
      openTasks: count.count,
      ...(count.atLeast === true ? { openTasksAtLeast: true as const } : {}),
    }
  }

  private static row(task: OpenTask): TaskRowData {
    const { id, instanceId, definition, elementId, elementName, assignee } = task
    const { createdAt, dueAt, followUpAt, priority } = task
    return {
      id,
      ...Fields.present({ instanceId }),
      ...(definition === undefined ? {} : { definition: DefinitionJson.of(definition) }),
      ...Fields.present({ elementId, elementName, assignee }),
      createdAt,
      ...Fields.present({ dueAt, followUpAt, priority }),
    }
  }
}
