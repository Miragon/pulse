import type {
  OpenTask,
  Page,
  PageCursor,
  ProcessRuntime,
  TaskCount,
  TaskFilter,
} from "@miragon/pulse-engine-core"

export type TaskPageReads = Pick<ProcessRuntime, "searchOpenTasks">

export type TaskListReads = Pick<ProcessRuntime, "searchOpenTasks" | "countOpenTasks">

export type TaskScope = TaskFilter

export interface TaskListRequest {
  readonly scope: TaskScope
  readonly after?: PageCursor
}

export interface TaskListFacts {
  readonly engine: string
  readonly asOf: Date
  readonly scope: TaskScope
  readonly page: Page<OpenTask>
  readonly count: TaskCount
}

export interface TaskListModel {
  readonly engine: string
  readonly asOf: Date
  readonly scope: TaskScope
  readonly rows: readonly OpenTask[]
  readonly next: PageCursor | undefined
  readonly part: boolean
  readonly count: TaskCount
}
