/**
 * Camunda 7's open user tasks per element beside the model's task list of the same process (#941,
 * the owner's call 3 of 2026-12-12): the reads the recording script of c7-core's status world makes
 * beside its screens (status-screens.test-support.ts into `C7_STATUS_SCREENS`), so the recording
 * keeps the answers the numbers test makes over them (data/running-open-tasks.numbers.test.ts):
 * `engine_activity_counts` of the process, the process flow's "Running" of it
 * (`engine_activity_statistics_data`) and the model's list of its open user tasks
 * (`engine_get_screen` `tasks`), one after the other. The tool and Running count the same at each
 * element, its open user tasks among them, and those are the list's rows at that element, the
 * list whole there (no part, no lower bound, one page), as task-lists.test-support.ts holds it to
 * the user task waits of each instance's screen.
 */

import type { TaskListData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ScreenFormData } from "../../data/json-forms.js"
import {
  ENGINE_ACTIVITY_COUNTS,
  ENGINE_ACTIVITY_STATISTICS_DATA,
  ENGINE_GET_SCREEN,
} from "../../tool-names.js"
import { TASK_LIST_FORM } from "../../tools/test-support/screen-forms.js"
import type { ActivityStatisticsData } from "../../view-models.js"
import type { ClusterRead } from "./c8-activity-counts.test-support.js"
import type { TasksAsked } from "./task-lists.test-support.js"

/** What `readElementTasks` read of one process. */
export interface ElementTasksRead {
  readonly counts: ActivityCountsData
  readonly running: ActivityStatisticsData
  readonly list: TaskListData
}

/** The tool's counts, Running and the task list of `asked`'s process, read one after the other. */
export async function readElementTasks(
  read: ClusterRead,
  { process }: TasksAsked,
): Promise<ElementTasksRead> {
  const counts = await read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, {
    processDefinitionKey: process,
  })
  const running = await read<ActivityStatisticsData>(ENGINE_ACTIVITY_STATISTICS_DATA, {
    processDefinitionKey: process,
    source: "runtime",
  })
  const form = await read<ScreenFormData>(ENGINE_GET_SCREEN, {
    screen: "tasks",
    processDefinitionKey: process,
  })
  return { counts, running, list: TASK_LIST_FORM.parse(form.data) }
}

interface Row {
  readonly activityId: string
  readonly running: number
  readonly incidents: number
  readonly incidentsInCalledInstances: number | null
  readonly failedJobs: number | null
  readonly openTasks: number | null
}

/** Each element's counts, by its id. */
const figuresOf = (rows: readonly Row[]) =>
  Object.fromEntries(
    rows.map((row) => [
      row.activityId,
      [row.running, row.incidents, row.incidentsInCalledInstances, row.failedJobs, row.openTasks],
    ]),
  )

/** The elements whose open user tasks a surface states as any but none. */
const stated = (rows: readonly Row[]) =>
  Object.fromEntries(
    rows.flatMap((row) => (row.openTasks === 0 ? [] : [[row.activityId, row.openTasks]])),
  )

/**
 * The tool and Running held to each other and to the list: the same counts at each element, the
 * open user tasks those the list holds there. Returns the open user tasks they state.
 */
export function holdElementTasks({ counts, running, list }: ElementTasksRead) {
  // toEqual: a flag the list leaves out is one that does not hold.
  expect({ part: list.part, next: list.next, totals: list.totals }).toEqual({
    part: undefined,
    next: null,
    totals: { openTasks: list.rows.length },
  })
  const listed: Record<string, number> = {}
  for (const { elementId } of list.rows) {
    if (elementId !== undefined) listed[elementId] = (listed[elementId] ?? 0) + 1
  }
  expect(figuresOf(running.activities)).toEqual(figuresOf(counts.activities))
  expect(stated(counts.activities)).toEqual(listed)
  return stated(running.activities)
}
