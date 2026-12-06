import type { Page, PageRequest } from "@miragon/pulse-engine-core"
import { OpenTasks } from "../mapping/open-tasks.js"
import { PageCursors } from "../mapping/page-cursors.js"
import { TaskFilters } from "../mapping/task-filters.js"
import type { OpenTask, TaskCount, TaskFilter } from "../model/tasks.js"
import type { CamundaClient } from "../rest/index.js"

export class TaskSearch {
  constructor(private readonly client: CamundaClient) {}

  async search(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>> {
    const query = TaskFilters.of(filter)
    if (query === undefined) {
      return { items: [] }
    }
    const answer = await this.client.openTasks(query, PageCursors.windowOf(page.limit, page.after))
    const items = answer.items.map((view) => OpenTasks.of(view))
    const seen = PageCursors.seenBefore(page.after) + items.length
    const more = items.length === page.limit && (answer.capped || seen < answer.total)
    return more && answer.endCursor !== undefined
      ? { items, next: PageCursors.next(seen, answer.endCursor) }
      : { items }
  }

  async count(filter: TaskFilter): Promise<TaskCount> {
    const query = TaskFilters.of(filter)
    if (query === undefined) {
      return { count: 0 }
    }
    const answer = await this.client.openTasks(query, { limit: 0 })
    return answer.capped ? { count: answer.total, atLeast: true } : { count: answer.total }
  }
}
