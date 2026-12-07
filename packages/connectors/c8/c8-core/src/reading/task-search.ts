import type { OpenTask, Page, PageRequest, TaskCount, TaskFilter } from "@miragon/pulse-engine-core"
import { JobWorkerTasks } from "../mapping/job-worker-tasks.js"
import { OpenTasks } from "../mapping/open-tasks.js"
import { PageCursors } from "../mapping/page-cursors.js"
import { TaskFilters } from "../mapping/task-filters.js"
import type { CamundaClient, SearchFilter, SearchPage } from "../rest/index.js"

interface TaskQueries {
  readonly tasks: SearchFilter
  readonly jobs: SearchFilter
}

const COUNTED = { limit: 0 } as const

export class TaskSearch {
  constructor(private readonly client: CamundaClient) {}

  async search(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>> {
    const queries = TaskSearch.queriesOf(filter)
    if (queries === undefined) {
      return { items: [] }
    }
    const [answer, jobWorkerTasks] = await Promise.all([
      this.client.openTasks(queries.tasks, PageCursors.windowOf(page.limit, page.after)),
      this.client.jobs(queries.jobs, COUNTED),
    ])
    const items = answer.items.map((view) => OpenTasks.of(view))
    const part = jobWorkerTasks.total > 0 ? { part: true as const } : {}
    const seen = PageCursors.seenBefore(page.after) + items.length
    const more = items.length === page.limit && (answer.capped || seen < answer.total)
    return more && answer.endCursor !== undefined
      ? { items, next: PageCursors.next(seen, answer.endCursor), ...part }
      : { items, ...part }
  }

  async count(filter: TaskFilter): Promise<TaskCount> {
    const queries = TaskSearch.queriesOf(filter)
    if (queries === undefined) {
      return { count: 0 }
    }
    const answers: readonly SearchPage<unknown>[] = await Promise.all([
      this.client.openTasks(queries.tasks, COUNTED),
      this.client.jobs(queries.jobs, COUNTED),
    ])
    const count = answers.reduce((sum, { total }) => sum + total, 0)
    return answers.some(({ capped }) => capped) ? { count, atLeast: true } : { count }
  }

  private static queriesOf(filter: TaskFilter): TaskQueries | undefined {
    const tasks = TaskFilters.of(filter)
    return tasks === undefined ? undefined : { tasks, jobs: JobWorkerTasks.filterOf(tasks) }
  }
}
