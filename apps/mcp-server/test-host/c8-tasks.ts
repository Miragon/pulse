import type { EngineReply } from "../test/engine-goldens/fake-c8-cluster.js"
import {
  meets,
  ORDER_DEFINITION_KEY,
  type Order,
  pageOf,
  REVIEW_ORDER,
  reviewKeysOf,
  RUNNING,
  type Search,
} from "./c8-world.js"

/**
 * The open user tasks of test:host's Camunda 8 cluster (c8-world.ts, #841 U3): each running
 * order's "Review order", a Camunda user task created a second after the order started, as
 * `POST /v2/user-tasks/search` answers it by the filter fields Pulse sends (an instance, a process
 * in its tenant or a version, an element, the open states), the oldest first. A client the
 * cluster grants no READ_USER_TASK is answered none, as 8.10 filters a search silently
 * (c8-engine.ts): its counts per element say so where a token runs at the review (decision 13).
 */

/** The state every task of the world is in. */
const CREATED = "CREATED"

/** An order's review task, as the cluster lists it. */
function taskOf(order: Order) {
  const { element, task } = reviewKeysOf(order)
  return {
    userTaskKey: task,
    name: "Review order",
    state: CREATED,
    assignee: null,
    elementId: REVIEW_ORDER,
    elementInstanceKey: element,
    processDefinitionId: "pulse-order",
    processDefinitionKey: ORDER_DEFINITION_KEY,
    processDefinitionVersion: 2,
    processInstanceKey: order.key,
    tenantId: "<default>",
    creationDate: new Date(Date.parse(order.startDate) + 1000).toISOString(),
    priority: 50,
  }
}

/** The oldest task first, as Pulse sorts a search of open tasks. */
const OLDEST_FIRST = (left: ReturnType<typeof taskOf>, right: ReturnType<typeof taskOf>) =>
  left.creationDate.localeCompare(right.creationDate)

/** The open user tasks a search names, to a client the cluster grants them (`granted`), else none. */
export function tasksFor(search: Search, granted: boolean): EngineReply {
  const filter = search.filter ?? {}
  const tasks = granted ? RUNNING.map(taskOf).sort(OLDEST_FIRST) : []
  return pageOf(
    tasks.filter((task) =>
      Object.entries(filter).every(([key, value]) =>
        meets((task as Readonly<Record<string, unknown>>)[key], value),
      ),
    ),
    search,
  )
}
