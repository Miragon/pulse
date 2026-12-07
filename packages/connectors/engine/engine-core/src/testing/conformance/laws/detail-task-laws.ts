import type { InstanceId } from "../../../model/ids.js"
import type { OpenTask, WaitState } from "../../../model/read-models.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { WORLD_INSTANCES } from "../world/world.js"

type UserTaskWait = Extract<WaitState, { readonly kind: "userTask" }>

const PAGE = { limit: 50 } as const

class TaskWaits {
  static async of(harness: ConformanceHarness, instanceId: InstanceId, law: string) {
    const detail = await harness.runtime.getInstanceDetail(instanceId)
    const waits = Ensure.defined(detail, law, `no detail for ${instanceId}`).waitStates.filter(
      (wait): wait is UserTaskWait => wait.kind === "userTask" && wait.instanceId === instanceId,
    )
    const { items, part } = await harness.runtime.searchOpenTasks({ instanceId }, PAGE)
    return { waits, tasks: items, part: part === true }
  }

  static placeOfWait({ taskId, elementId, createdAt }: UserTaskWait): string {
    return Ensure.describe({ id: taskId, elementId, createdAt })
  }

  static placeOfTask({ id, elementId, createdAt }: OpenTask): string {
    return Ensure.describe({ id, elementId, createdAt })
  }

  static waitsBeyondTheListedTasks(
    waits: readonly UserTaskWait[],
    tasks: readonly OpenTask[],
    law: string,
  ) {
    const left = [...waits]
    for (const task of tasks) {
      const place = TaskWaits.placeOfTask(task)
      const at = left.findIndex((wait) => TaskWaits.placeOfWait(wait) === place)
      Ensure.that(
        at >= 0,
        law,
        `no user task wait names the listed task ${place}; the waits left name ${JSON.stringify(left.map((wait) => TaskWaits.placeOfWait(wait)))}`,
      )
      left.splice(at, 1)
    }
    return left
  }

  static ensureBeyondOnlyAPart(
    beyond: readonly UserTaskWait[],
    tasks: readonly OpenTask[],
    part: boolean,
    law: string,
  ): void {
    const listed = new Set(tasks.map(({ id }) => id))
    for (const wait of beyond) {
      const place = TaskWaits.placeOfWait(wait)
      Ensure.that(part, law, `the wait ${place} names no task the search lists, which lists all`)
      Ensure.that(
        wait.taskId !== undefined && !listed.has(wait.taskId),
        law,
        `the wait ${place} beyond a search that lists a part names no task, or one it lists`,
      )
    }
  }

  static ensurePriorities(
    waits: readonly UserTaskWait[],
    tasks: readonly OpenTask[],
    law: string,
  ): void {
    for (const task of tasks) {
      const wait = waits.find(({ taskId }) => taskId === task.id)
      Ensure.that(
        wait?.priority === undefined || wait.priority === task.priority,
        law,
        `the wait at task ${task.id} names priority ${String(wait?.priority)}, the task ${Ensure.describe(task.priority)}`,
      )
    }
  }
}

const detailUserTaskNamesItsTask: ConformanceCase = {
  name: CASE.detailUserTaskNamesItsTask,
  async run(harness) {
    for (const { businessKey } of WORLD_INSTANCES) {
      const law = `${this.name} (${businessKey})`
      const instanceId = harness.world.instanceIds[businessKey]
      const { waits, tasks, part } = await TaskWaits.of(harness, instanceId, this.name)
      const beyond = TaskWaits.waitsBeyondTheListedTasks(waits, tasks, law)
      TaskWaits.ensureBeyondOnlyAPart(beyond, tasks, part, law)
      TaskWaits.ensurePriorities(waits, tasks, law)
    }
  },
}

export const DETAIL_TASK_LAWS: readonly ConformanceCase[] = [detailUserTaskNamesItsTask]
