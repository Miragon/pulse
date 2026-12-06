/**
 * The fixtures of `TaskReader`'s tests: a fake port that answers the task reads as the engine does
 * over a list of open tasks (the query of `POST /task` and of `GET /task` and its count, the
 * versions by their ids). Under src/testing, which the mutation run leaves out, but no part of the
 * ./testing entry: `files` keeps every `*.test-support.*` out of the tarball.
 */

import type { OperationInput } from "../port.js"
import { compareText } from "../records.js"
import { DefinitionReader } from "../runtime/definition-reader.js"
import { TaskReader } from "../runtime/task-reader.js"
import { omit } from "../util.js"
import { fakePort } from "./fake-port.js"

/** An open task as the engine holds it: its row and what only the engine's query reads. */
export interface FakeTask {
  readonly id: string
  readonly created: string
  readonly name?: string
  readonly assignee?: string
  readonly due?: string
  readonly followUp?: string
  readonly priority?: number
  readonly processInstanceId?: string
  readonly processDefinitionId?: string
  readonly taskDefinitionKey?: string
  readonly caseInstanceId?: string
  readonly tenantId?: string
  /** The key of the task's process (`processDefinitionKey` of the query); no field of the row. */
  readonly processKey?: string
}

export const ORDER_1 = { id: "order:1:a", key: "order", version: 1, name: "Order" }

/** A value of a body as a query spells it, a list joined by commas. */
function textOf(value: unknown): string {
  return Array.isArray(value) ? value.join(",") : String(value)
}

/** The criteria of a request, its body's fields and lists as a query spells them. */
function criteriaOf({ query, body }: OperationInput): Readonly<Record<string, string>> {
  const fields = [...Object.entries(body ?? {}), ...Object.entries(query)]
  return Object.fromEntries(
    fields.flatMap(([name, value]: [string, unknown]) =>
      value === undefined || ["sorting", "sortBy", "sortOrder"].includes(name)
        ? []
        : [[name, textOf(value)]],
    ),
  )
}

/** Whether `task` matches each criterion of a task query, as the engine reads it. */
function matches(task: FakeTask, criteria: Readonly<Record<string, string>>): boolean {
  const tests: Record<string, (value: string) => boolean> = {
    processDefinitionKey: (value) => task.processKey === value,
    processDefinitionId: (value) => task.processDefinitionId === value,
    processInstanceId: (value) => task.processInstanceId === value,
    taskDefinitionKey: (value) => task.taskDefinitionKey === value,
    tenantIdIn: (value) => value.split(",").includes(task.tenantId ?? ""),
    withoutTenantId: () => task.tenantId === undefined,
  }
  return Object.entries(criteria).every(([name, value]) => tests[name]?.(value) ?? true)
}

/** The row the engine answers for `task`: what it holds, each absent field null. */
function rowOf(task: FakeTask) {
  const fields = ["processInstanceId", "processDefinitionId", "taskDefinitionKey", "tenantId"]
  return { ...Object.fromEntries(fields.map((name) => [name, null])), ...omit(task, "processKey") }
}

/** The tasks a request finds, oldest first and then by id (by id alone where it sorts by `id`). */
function windowOf(tasks: readonly FakeTask[], input: OperationInput) {
  const byId = input.query.sortBy === "id"
  const found = tasks
    .filter((task) => matches(task, criteriaOf({ ...input, query: {} })))
    .sort(
      (left, right) =>
        (byId ? 0 : compareText(left.created, right.created)) || compareText(left.id, right.id),
    )
  const first = Number(input.query.firstResult ?? 0)
  return found.slice(first, first + Number(input.query.maxResults ?? found.length)).map(rowOf)
}

/** A port that answers the task reads over `tasks` and the versions of `versions` by their ids. */
export function taskPort(tasks: readonly FakeTask[], versions: readonly object[] = [ORDER_1]) {
  return fakePort({
    queryTasks: (input) => windowOf(tasks, input),
    getTasks: (input) => windowOf(tasks, { ...input, body: input.query }),
    getTasksCount: (input) => ({ count: windowOf(tasks, { ...input, body: input.query }).length }),
    getProcessDefinitions: ({ query }) =>
      versions.filter((version) =>
        (query.processDefinitionIdIn ?? "").split(",").includes((version as { id: string }).id),
      ),
  })
}

/** A reader over `port`. */
export function taskReaderOver(port: ReturnType<typeof taskPort>): TaskReader {
  return new TaskReader(port, new DefinitionReader(port))
}
