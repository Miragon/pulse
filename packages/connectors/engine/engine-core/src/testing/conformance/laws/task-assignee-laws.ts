import type { OpenTask } from "../../../model/read-models.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import { Ensure } from "../ensure.js"
import type { ConformanceHarness } from "../harness.js"
import { WORLD_TASK_ASSIGNEE } from "../world/world.js"
import { ORDER } from "./incident-scopes.js"
import { TaskScopes } from "./task-scopes.js"

class TaskAssignees {
  static async ofTheInstancesUserTaskWaits(
    harness: ConformanceHarness,
    task: OpenTask,
    law: string,
  ): Promise<readonly (string | undefined)[]> {
    const instanceId = Ensure.defined(task.instanceId, law, `task ${task.id} names no instance`)
    const detail = await harness.runtime.getInstanceDetail(instanceId)
    return (detail?.waitStates ?? []).flatMap((wait) =>
      wait.kind === "userTask" && wait.instanceId === instanceId ? [wait.assignee] : [],
    )
  }

  static async ensureNamed(harness: ConformanceHarness, task: OpenTask, law: string) {
    Ensure.that(
      task.assignee === WORLD_TASK_ASSIGNEE,
      law,
      `task ${task.id} names the assignee ${Ensure.describe(task.assignee)}, its user task assigns ${Ensure.describe(WORLD_TASK_ASSIGNEE)}`,
    )
    const assignees = await TaskAssignees.ofTheInstancesUserTaskWaits(harness, task, law)
    Ensure.that(
      assignees.length > 0 && assignees.every((assignee) => assignee === task.assignee),
      law,
      `task ${task.id} names the assignee ${Ensure.describe(task.assignee)}, the user task waits of ${Ensure.describe(task.instanceId)} name ${Ensure.describe(assignees)}`,
    )
  }
}

const tasksNameTheirAssignee: ConformanceCase = {
  name: CASE.tasksNameTheirAssignee,
  async run(harness) {
    const listed = await TaskScopes.listed(harness.runtime, { bpmnProcessId: ORDER })
    Ensure.that(listed.length > 0, this.name, `${ORDER} lists no open task`)
    for (const task of listed) {
      await TaskAssignees.ensureNamed(harness, task, this.name)
    }
  },
}

export const TASK_ASSIGNEE_LAWS: readonly ConformanceCase[] = [tasksNameTheirAssignee]
