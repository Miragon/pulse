/**
 * The open user tasks of an engine, counted and listed oldest first: `POST /task` (`queryTasks`)
 * sorted by creation and then by id, so tasks created in the same millisecond keep one order on
 * every read and pages go by offset (`FillingPages`); `GET /task/count` (`getTasksCount`). The
 * engine's task query holds active and suspended tasks, every task that has not ended. An element
 * of the filter is the diagram's, the task's definition key (`taskDefinitionKey`). A tenant of the
 * filter is one tenant's tasks (`tenantIdIn`, or `withoutTenantId` for those of none). Each page
 * reads the versions its tasks run by their ids.
 *
 * Camunda 7 also holds tasks outside any process instance, a standalone task and a case task, and
 * no filter leaves them out, so a read that names no process, version, element or instance holds
 * them, naming no instance, version or element (decision 22 of #841). A read that names one leaves
 * them out. A process, a version or an instance finds tasks of a process instance alone, so their
 * pages and counts are the engine's. An element alone finds a case task of the same key too: its
 * pages drop such a task and fill from further windows, and its count walks the element's tasks by
 * id, 500 a request, those in an instance counted, a lower bound past 5,000 (`atLeast`).
 */

import type {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceCount,
  InstanceId,
  Page,
  PageRequest,
  TenantId,
} from "@miragon/pulse-engine-core"
import { tenantBody, tenantPortQuery } from "../filters.js"
import { JsonView } from "../json-view.js"
import { type EnginePort, PAGE_SIZE, type Query } from "../port.js"
import { queryInput } from "../requests.js"
import { compact } from "../util.js"
import type { DefinitionReader } from "./definition-reader.js"
import { definitionIdOf, engineIdOf } from "./engine-ids.js"
import { FillingPages } from "./filling-pages.js"
import { versionIdsOf } from "./job-rows.js"
import { type OpenTask, openTaskOf, type TaskRow, taskRowsOf } from "./task-rows.js"

/** Which open tasks a search or a count finds; every field narrows it. */
export interface TaskFilter {
  readonly bpmnProcessId?: BpmnProcessId
  readonly definitionId?: DefinitionId
  readonly instanceId?: InstanceId
  readonly elementId?: ElementId
  readonly tenantId?: TenantId | null
}

/** How many open tasks a filter finds: exact, but an element's alone a lower bound past 5,000. */
export type TaskCount = InstanceCount

/** Oldest first, then by id: total, since an id is unique. */
const OLDEST_FIRST = [
  { sortBy: "created", sortOrder: "asc" },
  { sortBy: "id", sortOrder: "asc" },
] as const

/** The most tasks the count of an element alone walks before it is a lower bound. */
const MOST_WALKED = 10 * PAGE_SIZE

/** The order of that walk: by id alone, a total one. */
const BY_ID = { sortBy: "id", sortOrder: "asc" } as const

/** Whether `row` waits in a process instance. */
function inAnInstance(row: TaskRow): boolean {
  return row.processInstanceId !== undefined
}

/** Whether `filter` names a process, a version or an instance, which hold no task outside one. */
function namesInstances(filter: TaskFilter): boolean {
  const { bpmnProcessId, definitionId, instanceId } = filter
  return [bpmnProcessId, definitionId, instanceId].some((value) => value !== undefined)
}

/** The process, version, instance and element of `filter` as the task query names them. */
function scopeOf(filter: TaskFilter) {
  const { bpmnProcessId, definitionId, instanceId, elementId } = filter
  return compact({
    processDefinitionKey: bpmnProcessId === undefined ? undefined : definitionIdOf(bpmnProcessId),
    processDefinitionId: definitionId === undefined ? undefined : definitionIdOf(definitionId),
    processInstanceId: instanceId === undefined ? undefined : engineIdOf(instanceId),
    taskDefinitionKey: elementId,
  })
}

/** `filter` as the query of `GET /task` and `GET /task/count` spells it. */
function queryOf(filter: TaskFilter): Query {
  const { tenantId } = filter
  return { ...scopeOf(filter), ...(tenantId === undefined ? {} : tenantPortQuery(tenantId)) }
}

/** `filter` as the body of `POST /task` spells it, sorted oldest first. */
function bodyOf(filter: TaskFilter) {
  const { tenantId } = filter
  return {
    ...scopeOf(filter),
    ...(tenantId === undefined ? {} : tenantBody(tenantId)),
    sorting: OLDEST_FIRST,
  }
}

/** Counts and lists the open user tasks of an engine over its port. */
export class TaskReader {
  constructor(
    private readonly port: EnginePort,
    private readonly definitions: DefinitionReader,
  ) {}

  /** A page of the open tasks `filter` finds, oldest first, then by id. */
  async search(filter: TaskFilter, page: PageRequest): Promise<Page<OpenTask>> {
    const body = bodyOf(filter)
    const scoped = namesInstances(filter) || filter.elementId !== undefined
    const found = await new FillingPages(page).pageOf(async ({ firstResult, maxResults }) => {
      const query = { firstResult: String(firstResult), maxResults: String(maxResults) }
      const answer = await this.port.json("queryTasks", { pathArgs: [], query, body })
      return taskRowsOf(answer).map((row) => (scoped && !inAnInstance(row) ? undefined : row))
    })
    const versions = await this.definitions.refsOf(versionIdsOf(found.items))
    return { ...found, items: found.items.map((row) => openTaskOf(row, versions)) }
  }

  /** How many open tasks `filter` finds, as its search lists them. */
  async count(filter: TaskFilter): Promise<TaskCount> {
    if (filter.elementId !== undefined && !namesInstances(filter)) return this.walked(filter)
    const answer = await this.port.json("getTasksCount", queryInput(queryOf(filter)))
    return { count: JsonView.of(answer, "task count").requiredNumber("count") }
  }

  /** The count of an element alone: its tasks walked by id, those in an instance counted. */
  private async walked(filter: TaskFilter): Promise<TaskCount> {
    const listed = await this.port.list("getTasks", { ...queryOf(filter), ...BY_ID }, MOST_WALKED)
    const count = taskRowsOf(listed.items).filter(inAnInstance).length
    return listed.truncated ? { count, atLeast: true } : { count }
  }
}
