import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  PageCursor,
  TaskId,
  TenantId,
  type OpenTask,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { ScreenJson, TaskList } from "../../src/builder/index.js"
import { Processes } from "./support/processes.js"

const TASK: OpenTask = {
  id: TaskId("task-1"),
  instanceId: InstanceId("i-1"),
  definition: Processes.definition(2, "Order"),
  elementId: ElementId("Review"),
  elementName: "Review order",
  assignee: "demo",
  createdAt: IsoTimestamp("2026-11-19T08:30:00.000Z"),
  dueAt: IsoTimestamp("2026-11-20T08:30:00.000Z"),
  followUpAt: IsoTimestamp("2026-11-19T12:00:00.000Z"),
  priority: 50,
}

function json(
  items: readonly OpenTask[],
  changes: Partial<Parameters<typeof TaskList.of>[0]> = {},
) {
  return ScreenJson.taskList(
    TaskList.of({
      engine: "prod-a",
      asOf: Processes.AS_OF,
      scope: {},
      page: { items },
      count: { count: 3 },
      ...changes,
    }),
  )
}

describe("the task list's JSON form", () => {
  test("holds the whole engine's list in its order of keys, its count and each row", () => {
    const data = json([TASK])

    expect(Object.keys(data)).toStrictEqual(["engine", "asOf", "scope", "totals", "rows", "next"])
    expect(data).toStrictEqual({
      engine: "prod-a",
      asOf: "2026-11-19T09:00:00.000Z",
      scope: {},
      totals: { openTasks: 3 },
      rows: [
        {
          id: "task-1",
          instanceId: "i-1",
          definition: { id: "order:2", bpmnProcessId: "order", version: 2, name: "Order" },
          elementId: "Review",
          elementName: "Review order",
          assignee: "demo",
          createdAt: "2026-11-19T08:30:00.000Z",
          dueAt: "2026-11-20T08:30:00.000Z",
          followUpAt: "2026-11-19T12:00:00.000Z",
          priority: 50,
        },
      ],
      next: null,
    })
  })

  test("names its scope as the contract's filter does: a process in a tenant or in none, a version, an instance, an element", () => {
    const process = { bpmnProcessId: BpmnProcessId("order") }

    expect(json([], { scope: { ...process, tenantId: TenantId("eu") } }).scope).toStrictEqual({
      bpmnProcessId: "order",
      tenantId: "eu",
    })
    expect(json([], { scope: { ...process, tenantId: null } }).scope).toStrictEqual({
      bpmnProcessId: "order",
      tenantId: null,
    })
    expect(json([], { scope: process }).scope).toStrictEqual({ bpmnProcessId: "order" })
    const narrow = {
      definitionId: DefinitionId("order:2"),
      instanceId: InstanceId("i-1"),
      elementId: ElementId("Review"),
    }
    expect(json([], { scope: narrow }).scope).toStrictEqual({
      definitionId: "order:2",
      instanceId: "i-1",
      elementId: "Review",
    })
  })

  test("names a count the engine stopped at as a lower bound, a later page's cursor and a part", () => {
    const data = json([], {
      count: { count: 10_000, atLeast: true },
      page: { items: [], next: PageCursor("50:abc"), part: true },
    })

    expect(Object.keys(data).slice(-2)).toStrictEqual(["next", "part"])
    expect(data).toMatchObject({
      totals: { openTasks: 10_000, openTasksAtLeast: true },
      next: "50:abc",
      part: true,
    })
    expect(json([]).totals).toStrictEqual({ openTasks: 3 })
  })

  test("leaves out what a task does not name: a Camunda 7 task outside any instance has its id and creation alone", () => {
    const outside: OpenTask = {
      id: TaskId("standalone"),
      createdAt: IsoTimestamp("2026-11-19T07:00:00.000Z"),
    }
    const tenant = { ...TASK, definition: { ...TASK.definition!, tenantId: TenantId("eu") } }

    const data = json([outside, tenant])

    expect(data.rows[0]).toStrictEqual({ id: "standalone", createdAt: "2026-11-19T07:00:00.000Z" })
    expect(data.rows[1]?.definition).toMatchObject({ tenantId: "eu" })
  })

  test("survives JSON as it is", () => {
    const data = json([TASK, { id: TaskId("task-2"), createdAt: TASK.createdAt }], {
      scope: { bpmnProcessId: BpmnProcessId("order"), tenantId: null },
    })

    expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
  })
})
