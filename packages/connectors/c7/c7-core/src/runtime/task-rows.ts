/**
 * The open user tasks as the engine answers them (`/task`), read through `JsonView`, so an
 * unusable one fails as `RuntimeError("unexpectedResponse")`, and as the task a task search lists.
 * A task names its element by its definition's key (`taskDefinitionKey`), the user task's id in
 * the diagram, a multi-instance task's on the activity it repeats. A task outside any process
 * instance (a standalone task, a case task) names no instance, version or element.
 */

import {
  type DefinitionRef,
  ElementId,
  InstanceId,
  type IsoTimestamp,
} from "@miragon/pulse-engine-core"
import { JsonView } from "../json-view.js"
import { compact } from "../util.js"
import { optionalTimestampOf, timestampOf } from "./timestamps.js"

/** An open task of the runtime. */
export interface TaskRow {
  readonly id: string
  readonly created: string
  readonly name?: string
  readonly assignee?: string
  readonly due?: string
  readonly followUp?: string
  readonly priority?: number
  /** None outside any process instance. */
  readonly processInstanceId?: string
  readonly processDefinitionId?: string
  readonly taskDefinitionKey?: string
}

/**
 * An open task as a task search lists it: its id, when it was created, its assignee, due and
 * follow-up dates and priority, and where it waits in an instance, its version where the engine
 * lists it, its element and the element's name as the task carries it.
 */
export interface OpenTask {
  readonly id: string
  readonly instanceId?: InstanceId
  readonly definition?: DefinitionRef
  readonly elementId?: ElementId
  readonly elementName?: string
  readonly assignee?: string
  readonly createdAt: IsoTimestamp
  readonly dueAt?: IsoTimestamp
  readonly followUpAt?: IsoTimestamp
  readonly priority?: number
}

function taskOf(record: JsonView): TaskRow {
  return {
    id: record.requiredString("id"),
    created: record.requiredString("created"),
    ...compact({
      name: record.optionalString("name"),
      assignee: record.optionalString("assignee"),
      due: record.optionalString("due"),
      followUp: record.optionalString("followUp"),
      priority: record.optionalNumber("priority"),
      processInstanceId: record.optionalString("processInstanceId"),
      processDefinitionId: record.optionalString("processDefinitionId"),
      taskDefinitionKey: record.optionalString("taskDefinitionKey"),
    }),
  }
}

/** The tasks of a list answer. */
export function taskRowsOf(answer: unknown): TaskRow[] {
  return JsonView.listOf(answer, "tasks").map((record) => taskOf(record))
}

/** Where `row` waits: its instance, its version in `versions`, its element and that one's name. */
function placeOf(row: TaskRow, versions: ReadonlyMap<string, DefinitionRef>) {
  const { processInstanceId, processDefinitionId, taskDefinitionKey } = row
  if (processInstanceId === undefined) return {}
  return compact({
    instanceId: InstanceId(processInstanceId),
    definition: processDefinitionId === undefined ? undefined : versions.get(processDefinitionId),
    elementId: taskDefinitionKey === undefined ? undefined : ElementId(taskDefinitionKey),
    elementName: row.name,
  })
}

/** `row` as the task a search lists, its version read from `versions` by its id. */
export function openTaskOf(row: TaskRow, versions: ReadonlyMap<string, DefinitionRef>): OpenTask {
  return {
    id: row.id,
    createdAt: timestampOf(row.created),
    ...placeOf(row, versions),
    ...compact({
      assignee: row.assignee,
      dueAt: optionalTimestampOf(row.due),
      followUpAt: optionalTimestampOf(row.followUp),
      priority: row.priority,
    }),
  }
}
