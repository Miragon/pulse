import type { TaskListData, TaskTotalsData } from "../format/task-list-data.js"

type TaskFigure = readonly [string | null, number | null, string | null]

export interface TaskListFiguresData {
  readonly totals: TaskTotalsData
  readonly rows: readonly TaskFigure[]
  readonly more: boolean
  readonly part: boolean
}

export class TaskFigures {
  static of(data: TaskListData): TaskListFiguresData {
    return {
      totals: data.totals,
      rows: data.rows
        .map(({ definition, elementId }): TaskFigure => [
          definition?.bpmnProcessId ?? null,
          definition?.version ?? null,
          elementId ?? null,
        ])
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right), "en")),
      more: data.next !== null,
      part: data.part === true,
    }
  }
}
