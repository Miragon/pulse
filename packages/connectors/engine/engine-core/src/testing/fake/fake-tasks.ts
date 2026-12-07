import { IsoTimestamp, TaskId } from "../../model/ids.js"
import type { TaskFilter } from "../../model/queries.js"
import type { DefinitionRef, OpenTask, WaitState } from "../../model/read-models.js"
import type { FakeEngineState, FakeInstance } from "./fake-engine-state.js"
import { FakeQueries } from "./fake-queries.js"

type UserTaskWait = Extract<WaitState, { readonly kind: "userTask" }>

type NamedTaskWait = UserTaskWait & {
  readonly taskId: TaskId
  readonly createdAt: IsoTimestamp
  readonly priority: number
}

const FIRST_CREATED_AT = Date.parse("2026-10-21T08:00:01Z")
const APART_MS = 1000
const DEFAULT_PRIORITY = 50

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

  waitsOf(instance: FakeInstance): readonly WaitState[] {
    return FakeTasks.named(instance, this.state.instances.indexOf(instance))
  }

  private static named(instance: FakeInstance, index: number): WaitState[] {
    const createdAt = IsoTimestamp(new Date(FIRST_CREATED_AT + index * APART_MS).toISOString())
    let token = 0
    return instance.waitStates.map((wait) => {
      if (wait.kind !== "userTask") return wait
      const id = token === 0 ? instance.summary.id : `${instance.summary.id}-${String(token)}`
      token += 1
      return { ...wait, taskId: TaskId(`task-of-${id}`), createdAt, priority: DEFAULT_PRIORITY }
    })
  }

  private static tasksOf(instance: FakeInstance, index: number): OpenTask[] {
    return FakeTasks.named(instance, index)
      .filter((wait): wait is NamedTaskWait => wait.kind === "userTask")
      .map((wait) => ({
        id: wait.taskId,
        instanceId: instance.summary.id,
        definition: instance.summary.definition,
        elementId: wait.elementId,
        createdAt: wait.createdAt,
        priority: wait.priority,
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
