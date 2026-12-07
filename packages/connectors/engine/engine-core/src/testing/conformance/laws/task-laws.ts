import type { InstanceId } from "../../../model/ids.js"
import type { OpenTask } from "../../../model/read-models.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { ORDER, REVIEW } from "./incident-scopes.js"
import { TaskScopes } from "./task-scopes.js"

class TaskPlaces {
  static of(task: OpenTask) {
    const { definition } = task
    return {
      instanceId: task.instanceId,
      definition: definition && {
        id: definition.id,
        bpmnProcessId: definition.bpmnProcessId,
        tenantId: definition.tenantId,
        version: definition.version,
      },
      elementId: task.elementId,
    }
  }

  static byInstance<Place extends { readonly instanceId: string | undefined }>(
    places: Place[],
  ): Place[] {
    return places.sort((left, right) =>
      (left.instanceId ?? "").localeCompare(right.instanceId ?? ""),
    )
  }

  static async ensureWaitsThere(
    harness: ConformanceHarness,
    task: OpenTask,
    law: string,
  ): Promise<void> {
    const instanceId = Ensure.defined(task.instanceId, law, `task ${task.id} names no instance`)
    const detail = await harness.runtime.getInstanceDetail(instanceId)
    const waits = (detail?.waitStates ?? []).filter(
      (wait) => wait.kind === "userTask" && wait.instanceId === instanceId,
    )
    Ensure.that(
      waits.some((wait) => wait.elementId === task.elementId),
      law,
      `task ${task.id} names ${Ensure.describe(task.elementId)}, ${instanceId} waits at ${Ensure.describe(waits.map(({ elementId }) => elementId))}`,
    )
  }
}

const tasksOpen: ConformanceCase = {
  name: CASE.tasksOpen,
  async run(harness) {
    for (const [filter, expected] of TaskScopes.everyScope(harness)) {
      const found = await TaskScopes.listed(harness.runtime, filter)
      Ensure.sameSet(
        TaskScopes.instancesOf(found),
        expected,
        `${this.name} (${JSON.stringify(filter)})`,
      )
    }
  },
}

const tasksNameTheirPlace: ConformanceCase = {
  name: CASE.tasksNameTheirPlace,
  async run(harness) {
    const { definitionIds, instanceIds } = harness.world
    const listed = await TaskScopes.listed(harness.runtime, { bpmnProcessId: ORDER })
    const place = (instanceId: InstanceId, alias: "order@1" | "order@2", version: number) => ({
      instanceId,
      definition: { id: definitionIds[alias], bpmnProcessId: ORDER, tenantId: null, version },
      elementId: REVIEW,
    })
    const expected = [
      place(instanceIds["ORD-1001"], "order@1", 1),
      place(instanceIds["ORD-2001"], "order@2", 2),
    ]
    const actual = Ensure.describe(TaskPlaces.byInstance(listed.map((task) => TaskPlaces.of(task))))
    const wanted = Ensure.describe(TaskPlaces.byInstance(expected))
    Ensure.that(actual === wanted, this.name, `expected ${wanted}, got ${actual}`)
    for (const task of listed) {
      await TaskPlaces.ensureWaitsThere(harness, task, this.name)
    }
  },
}

const tasksCounted: ConformanceCase = {
  name: CASE.tasksCounted,
  async run(harness) {
    for (const [filter] of TaskScopes.everyScope(harness)) {
      await TaskScopes.ensureCounted(harness.runtime, filter, this.name)
    }
  },
}

const tasksListedWhole: ConformanceCase = {
  name: CASE.tasksListedWhole,
  async run(harness) {
    for (const [filter] of TaskScopes.everyScope(harness)) {
      await TaskScopes.ensureWhole(harness.runtime, filter, this.name)
    }
  },
}

export const TASK_LAWS: readonly ConformanceCase[] = [
  tasksOpen,
  tasksNameTheirPlace,
  tasksCounted,
  tasksListedWhole,
]
