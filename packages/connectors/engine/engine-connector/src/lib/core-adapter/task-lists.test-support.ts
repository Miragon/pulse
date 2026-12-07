/**
 * The model's task lists beside the screens that show the same open user tasks (#841, slice U6;
 * D2): the reads the recording scripts make beside the status surfaces, of a cluster
 * (c8-cockpit-reads.test-support.ts into `C8_STATUS_ENGINE`) and of Camunda 7's status world
 * (status-screens.test-support.ts into `C7_STATUS_SCREENS`), so each recording keeps the answers
 * the numbers test makes over them (data/screens/task-list-data.numbers.test.ts): the whole
 * engine's tasks (`engine_get_screen` `tasks`), a process's, the process's at its user task, its
 * latest version's at that task beside the web app's process screen of that version
 * (`engine_screen_process_data`), and each listed instance's beside its instance screen
 * (`engine_screen_instance_data`). Each list reads whole there (no part, no lower bound, one page),
 * and the whole engine's holds every task another lists: a process's are its rows of that process,
 * at the task those at that element, a version's those of that version, an instance's those of that
 * instance, each in the whole list's order; an instance's tasks are the user task waits its screen
 * names, by their ids, elements and creations; and a version's tasks at its user task count the
 * tokens the process screen's badge counts running there, an open task each.
 */

import type { InstanceScreenData, ProcessScreenData, TaskListData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ScreenFormData } from "../../data/json-forms.js"
import {
  ENGINE_GET_SCREEN,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
} from "../../tool-names.js"
import { TASK_LIST_FORM } from "../../tools/test-support/screen-forms.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"

/** The process the lists read beside the whole engine's, and its user task. */
export interface TasksAsked {
  readonly process: string
  readonly element: string
}

/** The tasks of a cluster seeded with the kit's world: pulse-order's reviews. */
export const CLUSTER_TASK_LISTS: TasksAsked = {
  process: "pulse-order",
  element: "Activity_ReviewOrder",
}

/** An instance's task list and its instance screen. */
interface InstanceTasks {
  readonly list: TaskListData
  readonly screen: InstanceScreenData
}

/** What `readTaskLists` read. */
export interface TaskListsRead {
  readonly whole: TaskListData
  readonly process: TaskListData
  readonly atElement: TaskListData
  readonly version: { readonly list: TaskListData; readonly screen: ProcessScreenData }
  readonly instances: readonly InstanceTasks[]
}

/** The model's task list of `args`, read through `read`. */
async function tasksOf(read: ClusterRead, args: Record<string, unknown>): Promise<TaskListData> {
  const form = await read<ScreenFormData>(ENGINE_GET_SCREEN, { screen: "tasks", ...args })
  return TASK_LIST_FORM.parse(form.data)
}

/** The instances `list`'s rows wait in, each once, in the list's order. */
const instancesOf = (list: TaskListData): string[] => [
  ...new Set(list.rows.flatMap(({ instanceId }) => (instanceId === undefined ? [] : [instanceId]))),
]

/** The task lists of `asked` and the screens beside them, read through `read` one after the other. */
export async function readTaskLists(read: ClusterRead, asked: TasksAsked): Promise<TaskListsRead> {
  const { process, element } = asked
  const whole = await tasksOf(read, {})
  const inProcess = await tasksOf(read, { processDefinitionKey: process })
  const atElement = await tasksOf(read, { processDefinitionKey: process, activityId: element })
  const screen = await read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process })
  const version = await tasksOf(read, {
    processDefinitionId: screen.selected?.id,
    activityId: element,
  })
  const instances: InstanceTasks[] = []
  for (const instance of instancesOf(whole)) {
    instances.push({
      list: await tasksOf(read, { processInstanceId: instance }),
      screen: await read<InstanceScreenData>(ENGINE_SCREEN_INSTANCE_DATA, { instance }),
    })
  }
  return { whole, process: inProcess, atElement, version: { list: version, screen }, instances }
}

/** A task as the lists are compared by: its id, its element and when it was created. */
const placed = (rows: readonly { id?: string; elementId?: string; createdAt?: string }[]) =>
  rows.map(({ id, elementId, createdAt }) => [id, elementId, createdAt]).sort()

/** Each list of `read`, held to the whole engine's and to the screens beside it. */
export function holdTaskLists(read: TaskListsRead, { process, element }: TasksAsked): void {
  const { whole, version } = read
  const lists = [
    whole,
    read.process,
    read.atElement,
    version.list,
    ...read.instances.map((i) => i.list),
  ]
  for (const list of lists) {
    // toEqual: a flag the list leaves out is one that does not hold.
    expect({ part: list.part, next: list.next, totals: list.totals }).toEqual({
      part: undefined,
      next: null,
      totals: { openTasks: list.rows.length },
    })
  }
  const ids = (list: TaskListData) => list.rows.map(({ id }) => id)
  const where = (holds: (row: TaskListData["rows"][number]) => boolean) =>
    whole.rows.filter(holds).map(({ id }) => id)
  const ofProcess = (row: TaskListData["rows"][number]) => row.definition?.bpmnProcessId === process
  expect(ids(read.process)).toEqual(where(ofProcess))
  expect(ids(read.atElement)).toEqual(where((row) => ofProcess(row) && row.elementId === element))
  const selected = version.screen.selected?.id
  expect(ids(version.list)).toEqual(
    where((row) => row.definition?.id === selected && row.elementId === element),
  )
  const badge = version.screen.badges.find(({ elementId }) => elementId === element)
  expect(version.list.totals.openTasks).toBe(badge?.running ?? 0)
  expect(read.instances.map(({ screen }) => screen.instance.id)).toEqual(instancesOf(whole))
  for (const { list, screen } of read.instances) {
    expect(ids(list)).toEqual(where((row) => row.instanceId === screen.instance.id))
    const waits = screen.waits.filter(({ kind }) => kind === "userTask")
    expect(placed(list.rows)).toEqual(
      placed(
        waits.map(({ taskId, elementId, createdAt }) => ({ id: taskId, elementId, createdAt })),
      ),
    )
  }
}
