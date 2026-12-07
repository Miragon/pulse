import { IsoTimestamp, TaskId } from "../../model/ids.js"
import type { TaskFilter } from "../../model/queries.js"
import type { DefinitionRef, OpenTask, WaitState } from "../../model/read-models.js"
import type { FakeEngineState, FakeInstance } from "./fake-engine-state.js"
import { FakeQueries } from "./fake-queries.js"

type UserTaskWait = Extract<WaitState, { readonly kind: "userTask" }>

const FIRST_CREATED_AT = Date.parse("2026-10-21T08:00:01Z")
const APART_MS = 1000

export class FakeTasks {
  constructor(private readonly state: FakeEngineState) {}

  matching(filter: TaskFilter): readonly OpenTask[] {
    return this.state.instances
      .flatMap((instance, index) =>
        FakeQueries.isRunning(instance.summary) ? FakeTasks.tasksOf(instance, index) : [],
      )
      .filter((task) => FakeTasks.inScope(task, filter))
      .sort((left, right) => FakeTasks.oldestFirst(left, right))
  }

  private static tasksOf(instance: FakeInstance, index: number): OpenTask[] {
    const createdAt = IsoTimestamp(new Date(FIRST_CREATED_AT + index * APART_MS).toISOString())
    return instance.waitStates
      .filter((wait): wait is UserTaskWait => wait.kind === "userTask")
      .map((wait, token) => ({
        id: TaskId(
          token === 0
            ? `task-of-${instance.summary.id}`
            : `task-of-${instance.summary.id}-${String(token)}`,
        ),
        instanceId: instance.summary.id,
        definition: instance.summary.definition,
        elementId: wait.elementId,
        createdAt,
        ...(wait.elementName === undefined ? {} : { elementName: wait.elementName }),
        ...(wait.assignee === undefined ? {} : { assignee: wait.assignee }),
        ...(wait.dueAt === undefined ? {} : { dueAt: wait.dueAt }),
      }))
  }

  private static inScope(task: OpenTask, filter: TaskFilter): boolean {
    return (
      FakeTasks.inProcess(task.definition, filter) &&
      (filter.instanceId === undefined || task.instanceId === filter.instanceId) &&
      (filter.elementId === undefined || task.elementId === filter.elementId)
    )
  }

  private static inProcess(ref: DefinitionRef | undefined, filter: TaskFilter): boolean {
    const { bpmnProcessId, definitionId, tenantId } = filter
    return (
      (bpmnProcessId === undefined || ref?.bpmnProcessId === bpmnProcessId) &&
      (definitionId === undefined || ref?.id === definitionId) &&
      (tenantId === undefined || ref?.tenantId === tenantId)
    )
  }

  private static oldestFirst(left: OpenTask, right: OpenTask): number {
    if (left.createdAt !== right.createdAt) {
      return left.createdAt < right.createdAt ? -1 : 1
    }
    if (left.id === right.id) {
      return 0
    }
    return left.id < right.id ? -1 : 1
  }
}
