/**
 * What the open user tasks an inspection reads (`GET /task` of the inspected tree's instances) say
 * of each task beside the inspection's wait, which keeps its id, assignee and due date: when it was
 * created and its priority, by the task's id, so an instance's detail names a user task wait's task
 * as the task search lists it, from the rows the inspection already reads. A row without an id
 * names nothing. Pure.
 */

import type { IsoTimestamp } from "@miragon/pulse-engine-core"
import { num, type Rec, str } from "../records.js"
import { compact } from "../util.js"
import { optionalTimestampOf } from "./timestamps.js"

/** A task's creation and priority, where its row names them. */
interface InspectedTask {
  readonly createdAt?: IsoTimestamp
  readonly priority?: number
}

/** The inspected tree's open user tasks, by their ids. */
export type InspectedTasks = ReadonlyMap<string, InspectedTask>

/** The creation and priority of each task of `rows`, as the engine's task rows name them. */
export function inspectedTasksOf(rows: readonly Rec[]): InspectedTasks {
  return new Map(
    rows.flatMap((row) => {
      const id = str(row, "id")
      if (id === undefined) return []
      const task = compact({
        createdAt: optionalTimestampOf(str(row, "created")),
        priority: num(row, "priority"),
      })
      return [[id, task] as const]
    }),
  )
}
