import type { OpenTask, Page } from "@miragon/pulse-engine-core"
import type {
  TaskListFacts,
  TaskListModel,
  TaskListReads,
  TaskListRequest,
  TaskPageReads,
} from "./task-list-model.js"

export class TaskList {
  static readonly PAGE_SIZE = 50

  static async read(
    engine: string,
    request: TaskListRequest,
    reads: TaskListReads,
    now: () => Date,
  ): Promise<TaskListModel> {
    const asOf = now()
    const { scope } = request
    const [page, count] = await Promise.all([
      TaskList.page(reads, request),
      reads.countOpenTasks({ ...scope }),
    ])
    return TaskList.of({ engine, asOf, scope, page, count })
  }

  static page(reads: TaskPageReads, { scope, after }: TaskListRequest): Promise<Page<OpenTask>> {
    return reads.searchOpenTasks(
      { ...scope },
      { limit: TaskList.PAGE_SIZE, ...(after === undefined ? {} : { after }) },
    )
  }

  static of(facts: TaskListFacts): TaskListModel {
    return {
      engine: facts.engine,
      asOf: facts.asOf,
      scope: facts.scope,
      rows: facts.page.items,
      next: facts.page.next,
      part: facts.page.part === true,
      count: facts.count,
    }
  }
}
